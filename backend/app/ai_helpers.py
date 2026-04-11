import json
import os
import re
from difflib import SequenceMatcher
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException

from app import config
from app.schemas import ResumeDraftRequest

GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


def _strip_urls(text: str) -> str:
    return re.sub(r"https?://\S+|www\.\S+", "", text)


def _clean_context_text(text: str) -> str:
    cleaned = _strip_urls(text or "")
    cleaned = re.sub(r"\[[^\]]+\]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -,:;|")
    return cleaned


def _normalize_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "name": (profile.get("name") or "").strip(),
        "bio": (profile.get("bio") or "").strip(),
        "location": (profile.get("location") or "").strip(),
        "phone": (profile.get("phone") or "").strip(),
        "linkedin": (profile.get("linkedin") or "").strip(),
        "skills": profile.get("skills") or [],
        "experiences": profile.get("experiences") or [],
        "educations": profile.get("educations") or [],
        "career_preferences": profile.get("career_preferences") or {},
    }


def _get_profile_for_user(current_user: str) -> Dict[str, Any]:
    result = (
        config.supabase.table("profiles")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    if not result.data:
        raise HTTPException(
            status_code=400,
            detail="Complete your profile before generating a resume draft.",
        )

    profile = _normalize_profile(result.data[0])
    has_resume_content = bool(
        profile["name"]
        or profile["bio"]
        or profile["skills"]
        or profile["experiences"]
        or profile["educations"]
    )
    if not has_resume_content:
        raise HTTPException(
            status_code=400,
            detail=(
                "Add profile details like skills, education, "
                "or experience before generating a draft."
            ),
        )
    return profile


def _get_job_context(payload: ResumeDraftRequest, current_user: str) -> Dict[str, str]:
    if payload.tracked_job_id is not None:
        result = (
            config.supabase.table("jobs")
            .select("*")
            .eq("id", payload.tracked_job_id)
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=404, detail="Tracked job not found.")

        job = result.data[0]
        if job.get("user_email") != current_user:
            raise HTTPException(status_code=403, detail="Access forbidden.")

        return {
            "job_title": (job.get("title") or "").strip(),
            "company": (job.get("company") or "").strip(),
            "location": (job.get("location") or "").strip(),
            "description": "",
            "requirements": "",
            "additional_context": _clean_context_text(job.get("contact_notes") or ""),
        }

    context = {
        "job_title": payload.job_title.strip(),
        "company": payload.company.strip(),
        "location": payload.location.strip(),
        "description": _clean_context_text(payload.description.strip()),
        "requirements": _clean_context_text(payload.requirements.strip()),
        "additional_context": _clean_context_text(payload.additional_context.strip()),
    }

    if not context["job_title"] or not context["company"]:
        raise HTTPException(
            status_code=400,
            detail="Provide a job title and company, or select a tracked job.",
        )

    return context


def _saved_document_payload(
    current_user: str,
    document_type: str,
    current_draft: str,
    tracked_job_id: Optional[int],
    job_context: Dict[str, str],
) -> Dict[str, Any]:
    role_title = job_context.get("job_title") or "Saved draft"
    label = "Resume" if document_type == "resume" else "Cover Letter"
    return {
        "user_email": current_user,
        "document_type": document_type,
        "content": current_draft.strip(),
        "tracked_job_id": tracked_job_id,
        "title": f"{label} - {role_title}",
        **job_context,
    }


def _legacy_saved_document_payload(
    current_user: str,
    document_type: str,
    current_draft: str,
    tracked_job_id: Optional[int],
    job_context: Dict[str, str],
) -> Dict[str, Any]:
    role_title = job_context.get("job_title") or "Saved draft"
    label = "Resume" if document_type == "resume" else "Cover Letter"
    return {
        "user_email": current_user,
        "doc_type": document_type,
        "content": current_draft.strip(),
        "job_id": tracked_job_id,
        "job_title": role_title,
        "company": job_context.get("company", ""),
        "title": f"{label} - {role_title}",
    }


def _build_resume_prompt(profile: Dict[str, Any], job_context: Dict[str, str]) -> str:
    profile_json = json.dumps(profile, indent=2)
    job_context_json = json.dumps(job_context, indent=2)
    return f"""
Create a complete, plain-text, professional resume draft that sounds polished and application-ready.
Use only the candidate information provided below.
Do not invent metrics, projects, employers, dates, degrees, or skills.
If something is missing, omit it gracefully.
Do not return markdown, asterisks, code fences, or commentary.
Do not stop early. Return the full resume in one response.
Write in a professional resume tone suitable for a real job application.
Use concise, strong phrasing and resume-style language.

Required output sections in this exact order:
CONTACT INFORMATION
PROFESSIONAL SUMMARY
EDUCATION
EXPERIENCE
SKILLS

Resume rules:
- Do not print the heading "CONTACT INFORMATION" in the final output.
- Start with the candidate's name and contact details only.
- PROFESSIONAL SUMMARY must be 2-4 polished sentences tailored to the target job.
- EDUCATION should list each school with degree, field of study, location, and dates when available.
- Each experience entry must include title, company, location, and dates when available.
- Each experience entry should have 2-4 strong bullet points when source details exist.
- Skills should be a clean comma-separated list at the end.
- If only limited data is available, still produce all sections with the available details.

Candidate profile JSON:
{profile_json}

Target job context JSON:
{job_context_json}
""".strip()


def _build_cover_letter_prompt(profile: Dict[str, Any], job_context: Dict[str, str]) -> str:
    profile_json = json.dumps(profile, indent=2)
    job_context_json = json.dumps(job_context, indent=2)
    return f"""
Create a complete, plain-text, professional cover letter draft that sounds
polished, credible, and suitable for a real job application.
Use only the candidate information provided below.
Do not invent metrics, projects, employers, dates, degrees, or skills.
If something is missing, omit it gracefully.
Do not return markdown, asterisks, code fences, or commentary.
Do not stop early. Return the full cover letter in one response.
Write in a confident but natural tone that a candidate could realistically send.

Cover letter rules:
- Include a greeting addressed to the hiring team at the company.
- Write 4-5 substantive paragraphs.
- Open with a strong statement of interest in the exact job title.
- Explain fit for the role using the candidate's real background only.
- Highlight relevant experience, education, and skills naturally.
- Sound tailored to the company and role, not generic.
- End with a professional closing and candidate name.

Candidate profile JSON:
{profile_json}

Target job context JSON:
{job_context_json}
""".strip()


def _build_improve_draft_prompt(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
    document_type: str,
    current_draft: str,
    action: str,
) -> str:
    profile_json = json.dumps(profile, indent=2)
    job_context_json = json.dumps(job_context, indent=2)
    action_instructions = _get_improve_action_instructions(action, document_type)
    rewrite_rules = ""
    if action == "rewrite":
        rewrite_rules = """
Rewrite-specific requirements:
- Replace most sentence wording instead of lightly editing the current draft.
- Avoid copying long phrases from the current draft unless they are required facts.
- Rework the flow and phrasing so the result reads like a newly written version.
""".strip()
    return f"""
You are improving an existing {document_type} draft for a real job application.
Revise the draft according to the requested action.
Keep the content grounded in the candidate profile and job context.
Do not invent metrics, projects, employers, dates, degrees, or skills.
Return a complete revised version of the entire draft, not a fragment.
Do not stop after the opening lines.
Preserve the original document structure unless the action explicitly calls for tightening it.
If the requested action is rewrite, professional, or expand, a lightly edited
copy of the current draft is not acceptable.
Return only the improved draft text with no commentary or notes.

Requested action:
{action}

Revision instructions:
{action_instructions}

{rewrite_rules}

Candidate profile JSON:
{profile_json}

Target job context JSON:
{job_context_json}

Current draft:
{current_draft}
""".strip()


def _get_improve_action_instructions(action: str, document_type: str) -> str:
    if action == "rewrite":
        if document_type == "resume":
            return (
                "- Rewrite the entire resume from top to bottom.\n"
                "- Keep the document job-ready, polished, and factually grounded.\n"
                "- Use fresh wording and stronger phrasing across the summary, "
                "experience, and skills sections.\n"
                "- Make the rewritten version materially different in wording and "
                "flow from the current draft.\n"
                "- Return a complete replacement draft, not notes or commentary."
            )
        return (
            "- Rewrite the entire cover letter from top to bottom.\n"
            "- Keep the letter polished, tailored, and factually grounded.\n"
            "- Use fresh wording for the introduction, body, transitions, and "
            "closing so it reads like a new draft.\n"
            "- Make the rewritten version materially different in wording and "
            "flow from the current draft.\n"
            "- Return a complete replacement draft, not notes or commentary."
        )

    if action == "professional":
        if document_type == "resume":
            return (
                "- Rewrite the entire resume in a more polished, formal, "
                "job-ready tone.\n"
                "- Strengthen wording across the summary, experience, and "
                "skills sections.\n"
                "- Make the final text noticeably different from the current "
                "draft while preserving factual accuracy.\n"
                "- A few small wording swaps are not enough."
            )
        return (
            "- Rewrite the entire cover letter in a more polished, confident, "
            "job-ready tone.\n"
            "- Improve the opening, transitions, and closing so it reads like "
            "a real application letter.\n"
            "- Make the final text noticeably different from the current draft "
            "while preserving factual accuracy.\n"
            "- A few small wording swaps are not enough."
        )

    if action == "shorten":
        return (
            "- Keep the same meaning, but make the draft shorter and tighter.\n"
            "- Remove repetition and weaker filler language.\n"
            "- Return the full revised draft, not notes or a summary."
        )

    if action == "expand":
        if document_type == "resume":
            return (
                "- Expand the resume with fuller, job-relevant detail pulled "
                "from the profile and job context.\n"
                "- Add richer summary language and more substantial experience "
                "bullet points when source details exist.\n"
                "- Make the result longer and more detailed, while staying "
                "factually grounded."
            )
        return (
            "- Expand the cover letter into a fuller, more detailed job-ready "
            "letter.\n"
            "- Add more tailored detail about fit, motivation, and relevant "
            "background using only provided information.\n"
            "- Make the result longer and more detailed, while staying "
            "factually grounded."
        )

    return "- Return a complete improved draft."


def _format_date_range(start_date: str, end_date: str, is_current: bool) -> str:
    start = start_date or ""
    end = "Present" if is_current else (end_date or "")

    if start and end:
        return f"{start} - {end}"
    if start:
        return start
    if end:
        return end
    return ""


def _build_contact_line(profile: Dict[str, Any]) -> str:
    parts = [
        profile.get("location", ""),
        profile.get("phone", ""),
        profile.get("linkedin", ""),
    ]
    return " | ".join(part for part in parts if part)


def _build_local_resume_draft(profile: Dict[str, Any], job_context: Dict[str, str]) -> str:
    lines = []

    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"

    lines.append(profile.get("name") or "Candidate")
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    lines.append("")
    lines.append("PROFESSIONAL SUMMARY")
    if profile.get("bio"):
        summary = profile["bio"].strip()
        lines.append(
            f"{summary} Offering relevant experience and technical "
            f"skills aligned with {role} opportunities at {company}."
        )
    else:
        lines.append(
            "Emerging candidate with relevant academic and practical "
            f"experience prepared to contribute in {role} opportunities "
            f"at {company}."
        )

    lines.append("")
    lines.append("EDUCATION")
    educations = profile.get("educations") or []
    if educations:
        for education in educations:
            school = education.get("school", "").strip() or "Education"
            degree_parts = [
                education.get("degree", "").strip(),
                education.get("field_of_study", "").strip(),
            ]
            degree_line = ", ".join(part for part in degree_parts if part)
            meta_parts = [
                education.get("location", "").strip(),
                _format_date_range(
                    education.get("start_date", "").strip(),
                    education.get("end_date", "").strip(),
                    bool(education.get("is_current")),
                ),
            ]
            lines.append(school)
            if degree_line:
                lines.append(degree_line)
            meta_line = " | ".join(part for part in meta_parts if part)
            if meta_line:
                lines.append(meta_line)
            description = (education.get("description") or "").strip()
            if description:
                lines.append(description)
            lines.append("")
    else:
        lines.append("Education details available upon request.")
        lines.append("")

    lines.append("")
    lines.append("EXPERIENCE")
    experiences = profile.get("experiences") or []
    if experiences:
        for experience in experiences:
            header_parts = [
                experience.get("title", "").strip(),
                experience.get("company", "").strip(),
            ]
            header = " at ".join(part for part in header_parts if part)
            if not header:
                header = "Experience"

            meta_parts = [
                experience.get("location", "").strip(),
                _format_date_range(
                    experience.get("start_date", "").strip(),
                    experience.get("end_date", "").strip(),
                    bool(experience.get("is_current")),
                ),
            ]
            lines.append(header)
            meta_line = " | ".join(part for part in meta_parts if part)
            if meta_line:
                lines.append(meta_line)

            description = (experience.get("description") or "").strip()
            if description:
                lines.append(f"- {description}")
                lines.append(
                    "- Applied relevant skills and judgment in work "
                    f"aligned with {role} expectations."
                )
            else:
                lines.append(
                    "- Contributed meaningful work in support of "
                    f"{header.lower()}."
                )
            lines.append("")
    else:
        lines.append("Additional experience details available upon request.")
        lines.append("")

    lines.append("SKILLS")
    skills = profile.get("skills") or []
    lines.append(", ".join(skills) if skills else "Skills available upon request.")

    return "\n".join(lines).strip()


def _build_local_expanded_resume(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"
    description = (job_context.get("description") or "").strip()
    requirements = (job_context.get("requirements") or "").strip()
    extra_context = (job_context.get("additional_context") or "").strip()
    skills = [skill.strip() for skill in (profile.get("skills") or []) if skill.strip()]
    bio = (profile.get("bio") or "").strip()

    lines = [profile.get("name") or "Candidate"]
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    lines.extend(["", "PROFESSIONAL SUMMARY"])
    summary_sentences = []
    if bio:
        summary_sentences.append(bio.rstrip("."))
    else:
        summary_sentences.append(
            "Early-career candidate with developing technical and collaborative "
            "experience"
        )
    summary_sentences.append(
        f"Prepared to contribute in {role} opportunities at {company} with a "
        "professional, dependable approach to execution"
    )
    if requirements:
        summary_sentences.append(
            f"Especially aligned with work involving {requirements.strip().rstrip('.')}"
        )
    elif description or extra_context:
        summary_sentences.append(
            "Motivated by roles that emphasize "
            f"{(description or extra_context).strip().rstrip('.')}"
        )
    if skills:
        summary_sentences.append(
            f"Brings strengths in {', '.join(skills[:5])}"
        )
    lines.append(". ".join(sentence.rstrip(".") for sentence in summary_sentences) + ".")

    educations = profile.get("educations") or []
    lines.extend(["", "EDUCATION"])
    if educations:
        for education in educations:
            school = education.get("school", "").strip() or "Education"
            degree = education.get("degree", "").strip()
            field = education.get("field_of_study", "").strip()
            location = education.get("location", "").strip()
            date_range = _format_date_range(
                education.get("start_date", "").strip(),
                education.get("end_date", "").strip(),
                bool(education.get("is_current")),
            )
            description_text = (education.get("description") or "").strip()

            lines.append(school)
            if degree and field:
                lines.append(f"{degree} in {field}")
            elif degree or field:
                lines.append(degree or field)

            meta_line = " | ".join(part for part in [location, date_range] if part)
            if meta_line:
                lines.append(meta_line)

            if description_text:
                lines.append(description_text)
            elif field:
                lines.append(
                    f"Academic preparation in {field} that supports continued growth "
                    f"for {role} work."
                )
            lines.append("")
    else:
        lines.append("Education details available upon request.")
        lines.append("")

    experiences = profile.get("experiences") or []
    lines.append("EXPERIENCE")
    if experiences:
        for experience in experiences:
            title = experience.get("title", "").strip() or "Experience"
            company_name = experience.get("company", "").strip()
            location = experience.get("location", "").strip()
            date_range = _format_date_range(
                experience.get("start_date", "").strip(),
                experience.get("end_date", "").strip(),
                bool(experience.get("is_current")),
            )
            description_text = (experience.get("description") or "").strip()

            header = " at ".join(part for part in [title, company_name] if part)
            lines.append(header or title)
            meta_line = " | ".join(part for part in [location, date_range] if part)
            if meta_line:
                lines.append(meta_line)

            if description_text:
                lines.append(f"- {description_text.rstrip('.')}.")
            else:
                lines.append(
                    f"- Supported day-to-day work with reliability, organization, "
                    f"and attention to detail in {title.lower()} responsibilities."
                )

            lines.append(
                f"- Built experience relevant to {role} expectations through "
                "problem-solving, collaboration, and steady follow-through."
            )
            if requirements:
                lines.append(
                    f"- Strengthened readiness for work involving "
                    f"{requirements.rstrip('.')}."
                )
            elif skills:
                lines.append(
                    f"- Applied and developed skills such as "
                    f"{', '.join(skills[:4])} in practical settings."
                )
            lines.append("")
    else:
        lines.append(
            f"- Continuing to build relevant experience for {role} work through "
            "coursework, projects, and hands-on learning."
        )
        lines.append(
            "- Demonstrates a willingness to learn quickly, communicate clearly, "
            "and contribute consistently."
        )
        lines.append("")

    lines.append("SKILLS")
    if skills:
        lines.append(f"Technical: {', '.join(skills)}")
        lines.append(
            "Professional: Communication, collaboration, adaptability, and "
            "attention to detail"
        )
    else:
        lines.append(
            "Technical and professional skills available from the candidate profile."
        )

    return "\n".join(lines).strip()


def _build_local_cover_letter_draft(
    profile: Dict[str, Any], job_context: Dict[str, str]
) -> str:
    name = profile.get("name") or "Candidate"
    company = job_context.get("company") or "your company"
    role = job_context.get("job_title") or "the role"
    location = job_context.get("location") or ""

    first_experience = (profile.get("experiences") or [{}])[0]
    first_education = (profile.get("educations") or [{}])[0]
    skills = ", ".join(profile.get("skills") or [])
    bio = profile.get("bio", "").strip()
    requirements = job_context.get("requirements", "").strip()
    extra_context = job_context.get("additional_context", "").strip()

    lines = [
        f"Dear Hiring Team at {company},",
        "",
        f"I am pleased to submit my application for the {role} position at {company}."
        if not location
        else (
            f"I am pleased to submit my application for the {role} position at "
            f"{company} in {location}."
        ),
        "",
    ]

    if bio:
        lines.append(
            f"{bio} I am particularly drawn to this opportunity because it aligns "
            "with the strengths and interests I have been developing through my "
            "academic and hands-on experience."
        )
    else:
        lines.append(
            "I am excited by the opportunity to contribute a strong work ethic, "
            "technical curiosity, and a thoughtful approach to problem-solving "
            "in a professional team environment."
        )
    lines.append("")

    if first_experience and any(first_experience.values()):
        lines.append(
            "Through my experience as "
            f"{first_experience.get('title', 'a contributor')} at "
            f"{first_experience.get('company', 'my previous organization')} "
            "I have strengthened my ability to collaborate effectively, solve "
            "problems with care, and deliver quality work in real-world settings."
        )
        description = (first_experience.get("description") or "").strip()
        if description:
            lines.append(
                f"In that role, I {description[0].lower() + description[1:]}"
                if len(description) > 1
                else description
            )
        lines.append("")

    if first_education and any(first_education.values()):
        lines.append(
            f"My academic background in "
            f"{first_education.get('field_of_study', 'my field')} at "
            f"{first_education.get('school', 'school')} has further prepared me "
            "to learn quickly, communicate clearly, and contribute with discipline "
            "in a demanding professional environment."
        )
        lines.append("")

    if skills:
        lines.append(
            f"I would bring strengths in {skills} to the {role} position, along "
            "with adaptability, attention to detail, and a genuine interest in "
            "building useful, high-quality work."
        )
        lines.append("")

    if requirements or extra_context:
        lines.append(
            "The role's focus on "
            f"{requirements or extra_context} is especially compelling to me, "
            "and I would welcome the opportunity to contribute in ways that "
            "support your team's goals."
        )
        lines.append("")

    lines.extend(
        [
            (
                "Thank you for your time and consideration. I would welcome "
                f"the opportunity to discuss how my background can support {company} "
                f"and the {role} position."
            ),
            "",
            "Sincerely,",
            name,
        ]
    )

    return "\n".join(lines).strip()


def _build_local_cover_letter_improvement(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
    action: str,
) -> str:
    name = profile.get("name") or "Candidate"
    company = job_context.get("company") or "your company"
    role = job_context.get("job_title") or "the role"
    location = job_context.get("location") or ""

    first_experience = (profile.get("experiences") or [{}])[0]
    first_education = (profile.get("educations") or [{}])[0]
    skills = ", ".join(profile.get("skills") or [])
    bio = profile.get("bio", "").strip()
    description = job_context.get("description", "").strip()
    requirements = job_context.get("requirements", "").strip()
    extra_context = job_context.get("additional_context", "").strip()

    def _continuation_sentence(text: str) -> str:
        cleaned = text.strip()
        if not cleaned:
            return ""
        cleaned = re.sub(r"^I\s+", "", cleaned, flags=re.IGNORECASE)
        if len(cleaned) > 1:
            cleaned = cleaned[0].lower() + cleaned[1:]
        return cleaned.rstrip(".")

    if action == "shorten":
        lines = [
            f"Dear Hiring Team at {company},",
            "",
            (
                f"I am applying for the {role} position."
            )
            if not location
            else (
                f"I am applying for the {role} position in {location}."
            ),
        ]

        if bio:
            lines.extend(
                [
                    "",
                    f"{bio} My background has prepared me to contribute "
                    "effectively from the start.",
                ]
            )
        elif skills:
            lines.extend(
                [
                    "",
                    f"I would bring strengths in {skills} to this opportunity.",
                ]
            )

        lines.extend(
            [
                "",
                (
                    "Thank you for your time and consideration. I would welcome "
                    "the opportunity to discuss my qualifications further."
                ),
                "",
                "Sincerely,",
                name,
            ]
        )
        return "\n".join(lines).strip()

    if action == "expand":
        lines = [
            f"Dear Hiring Team at {company},",
            "",
            (
                f"I am excited to apply for the {role} position at {company}."
            )
            if not location
            else (
                f"I am excited to apply for the {role} position at {company} "
                f"in {location}."
            ),
            "",
        ]

        if bio:
            lines.append(
                f"{bio} This opportunity stands out to me because it aligns with "
                "the direction of my academic preparation, hands-on work, and "
                "long-term professional growth."
            )
        else:
            lines.append(
                "This opportunity stands out to me because it reflects the kind "
                "of collaborative, challenging work environment where I can keep "
                "growing while contributing thoughtful and dependable work."
            )
        lines.append("")

        if first_experience and any(first_experience.values()):
            experience_paragraph = (
                "In my experience as "
                f"{first_experience.get('title', 'a contributor')} at "
                f"{first_experience.get('company', 'my previous organization')}, "
                "I built a stronger foundation in problem-solving, teamwork, and "
                "delivering work with care and consistency."
            )
            experience_description = (first_experience.get("description") or "").strip()
            if experience_description:
                experience_paragraph = (
                    f"{experience_paragraph} That experience included work where I "
                    f"{_continuation_sentence(experience_description)}."
                )
            lines.append(experience_paragraph)
            lines.append("")

        if first_education and any(first_education.values()):
            education_paragraph = (
                f"My education in "
                f"{first_education.get('field_of_study', 'my field')} at "
                f"{first_education.get('school', 'school')} has strengthened my "
                "ability to learn quickly, communicate clearly, and approach new "
                "technical challenges with discipline."
            )
            education_description = (first_education.get("description") or "").strip()
            if education_description:
                education_paragraph = (
                    f"{education_paragraph} {education_description.rstrip('.') }."
                )
            lines.append(education_paragraph)
            lines.append("")

        if skills:
            lines.append(
                f"I would bring strengths in {skills} to this position, along "
                "with adaptability, attention to detail, and a genuine interest "
                "in producing work that is both useful and dependable."
            )
            lines.append("")

        if requirements:
            lines.append(
                f"I am especially drawn to the emphasis on {requirements}, "
                "because it reflects the type of work where I am most motivated "
                "to keep developing and adding value."
            )
            lines.append("")
        elif description or extra_context:
            lines.append(
                f"I am especially interested in the focus on "
                f"{description or extra_context}, and I would welcome the chance "
                "to contribute in ways that support your team's priorities."
            )
            lines.append("")

        lines.extend(
            [
                (
                    "Thank you for your time and consideration. I would welcome "
                    f"the opportunity to discuss how my background, work ethic, "
                    f"and interest in {role} can support {company}."
                ),
                "",
                "Sincerely,",
                name,
            ]
        )
        return "\n".join(lines).strip()

    lines = [
        f"Dear Hiring Team at {company},",
        "",
        (
            f"I am pleased to submit my application for the {role} position at "
            f"{company}."
        )
        if not location
        else (
            f"I am pleased to submit my application for the {role} position at "
            f"{company} in {location}."
        ),
        "",
    ]

    if bio:
        lines.append(
            f"{bio} I am confident my background would allow me to contribute "
            "thoughtfully and professionally in this opportunity."
        )
    else:
        lines.append(
            "I am excited by the opportunity to contribute a strong work ethic, "
            "clear communication, and a professional approach to problem-solving "
            "in this role."
        )
    lines.append("")

    if first_experience and any(first_experience.values()):
        experience_paragraph = (
            "My experience as "
            f"{first_experience.get('title', 'a contributor')} at "
            f"{first_experience.get('company', 'my previous organization')} "
            "helped me strengthen my ability to collaborate effectively, manage "
            "responsibilities with care, and deliver quality work."
        )
        experience_description = (first_experience.get("description") or "").strip()
        if experience_description:
            experience_paragraph = (
                f"{experience_paragraph} In that role, I "
                f"{_continuation_sentence(experience_description)}."
            )
        lines.append(experience_paragraph)
        lines.append("")

    if first_education and any(first_education.values()):
        education_paragraph = (
            f"My academic background in "
            f"{first_education.get('field_of_study', 'my field')} at "
            f"{first_education.get('school', 'school')} has also prepared me to "
            "learn quickly, adapt to new expectations, and contribute with "
            "discipline in a professional environment."
        )
        education_description = (first_education.get("description") or "").strip()
        if education_description:
            education_paragraph = (
                f"{education_paragraph} {education_description.rstrip('.')}."
            )
        lines.append(education_paragraph)
        lines.append("")

    if skills:
        lines.append(
            f"I would bring strengths in {skills}, along with attention to "
            "detail, reliability, and a genuine interest in supporting strong "
            "team outcomes."
        )
        lines.append("")

    if requirements or extra_context:
        lines.append(
            "I am particularly interested in the role's focus on "
            f"{requirements or extra_context}, and I would value the chance to "
            "contribute in a way that supports your team and organization."
        )
        lines.append("")

    lines.extend(
        [
            (
                "Thank you for your time and consideration. I would welcome "
                f"the opportunity to discuss how my background can support "
                f"{company} and the {role} position."
            ),
            "",
            "Sincerely,",
            name,
        ]
    )
    return "\n".join(lines).strip()


def _build_stronger_expanded_cover_letter(
    current_draft: str,
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    expanded = _build_local_cover_letter_improvement(profile, job_context, "expand")
    current_length = len(current_draft.strip())
    target_length = max(int(current_length * 1.25), current_length + 180)
    if len(expanded.strip()) >= target_length:
        return expanded

    role = job_context.get("job_title") or "the role"
    company = job_context.get("company") or "the company"
    description = (job_context.get("description") or "").strip()
    requirements = (job_context.get("requirements") or "").strip()
    extra_context = (job_context.get("additional_context") or "").strip()
    skills = ", ".join(profile.get("skills") or [])

    extra_paragraphs = []
    if requirements:
        extra_paragraphs.append(
            f"I am also motivated by the opportunity to contribute to work that "
            f"emphasizes {requirements.rstrip('.')}. That focus matches the type "
            "of environment where I can keep building stronger judgment, deepen "
            "my technical foundation, and add value through careful execution."
        )
    elif description:
        extra_paragraphs.append(
            f"The scope of this opportunity, especially the work centered on "
            f"{description.rstrip('.')}, is especially appealing to me. It "
            "reflects the kind of role where curiosity, preparation, and steady "
            "follow-through can support meaningful team outcomes."
        )
    elif extra_context:
        extra_paragraphs.append(
            f"I am especially interested in the added context around "
            f"{extra_context.rstrip('.')}. It reinforces my interest in joining "
            "a team where I can contribute thoughtfully while continuing to grow."
        )

    if skills:
        extra_paragraphs.append(
            f"As I continue preparing for {role} opportunities, I would bring "
            f"developing strengths in {skills}, along with adaptability, clear "
            "communication, and a willingness to take ownership of details that "
            f"help {company} move work forward."
        )
    else:
        extra_paragraphs.append(
            f"I would approach the {role} opportunity with professionalism, "
            "reliability, and a strong willingness to learn quickly in support "
            f"of {company}'s goals."
        )

    closing_marker = "\n\nThank you for your time and consideration."
    insertion = "\n\n" + "\n\n".join(extra_paragraphs)
    if closing_marker in expanded:
        expanded = expanded.replace(closing_marker, insertion + closing_marker, 1)
    else:
        expanded = f"{expanded}{insertion}"

    return expanded


def _build_local_rewritten_resume(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"

    lines = [profile.get("name") or "Candidate"]
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    bio = (profile.get("bio") or "").strip()
    skills = [skill.strip() for skill in (profile.get("skills") or []) if skill.strip()]

    lines.extend(["", "SUMMARY"])
    if bio:
        lines.append(
            f"{bio} Prepared to contribute thoughtful, reliable work in "
            f"{role} opportunities with {company}, with emphasis on "
            "practical execution, communication, and steady growth."
        )
    else:
        lines.append(
            f"Early-career candidate prepared to support {role} work at "
            f"{company} through strong "
            "foundational skills, adaptability, and consistent follow-through."
        )

    educations = profile.get("educations") or []
    lines.extend(["", "EDUCATION"])
    if educations:
        for education in educations:
            school = education.get("school", "").strip() or "Education"
            field = education.get("field_of_study", "").strip()
            degree = education.get("degree", "").strip()
            headline = " - ".join(part for part in [school, field or degree] if part)
            meta = ", ".join(
                part for part in [
                    education.get("location", "").strip(),
                    _format_date_range(
                        education.get("start_date", "").strip(),
                        education.get("end_date", "").strip(),
                        bool(education.get("is_current")),
                    ),
                ] if part
            )
            lines.append(headline or school)
            if degree and field:
                lines.append(f"{degree} in {field}")
            elif degree and headline == school:
                lines.append(degree)
            if meta:
                lines.append(meta)
            description = (education.get("description") or "").strip()
            if description:
                lines.append(description)
            lines.append("")
    else:
        lines.append("Education details available upon request.")
        lines.append("")

    experiences = profile.get("experiences") or []
    lines.append("EXPERIENCE")
    if experiences:
        for experience in experiences:
            title = experience.get("title", "").strip() or "Experience"
            company_name = experience.get("company", "").strip()
            heading = " - ".join(part for part in [title, company_name] if part)
            meta = " | ".join(
                part for part in [
                    experience.get("location", "").strip(),
                    _format_date_range(
                        experience.get("start_date", "").strip(),
                        experience.get("end_date", "").strip(),
                        bool(experience.get("is_current")),
                    ),
                ] if part
            )
            lines.append(heading or title)
            if meta:
                lines.append(meta)
            description = (experience.get("description") or "").strip()
            if description:
                bullet_text = description.rstrip(".")
                lines.append(
                    f"- Delivered work involving "
                    f"{bullet_text[0].lower() + bullet_text[1:]}"
                    if len(bullet_text) > 1
                    else f"- {bullet_text}"
                )
            else:
                lines.append(
                    "- Contributed to team goals with reliability, "
                    "organization, and attention to detail."
                )
            lines.append("")
    else:
        lines.append(
            "- Practical experience is developing through coursework, "
            "projects, and hands-on learning."
        )
        lines.append("")

    lines.append("SKILLS")
    if skills:
        lines.append(" | ".join(skills))
    else:
        lines.append("Skills available from the candidate profile.")

    return "\n".join(lines).strip()


def _build_alternate_local_rewritten_resume(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"
    skills = [skill.strip() for skill in (profile.get("skills") or []) if skill.strip()]
    bio = (profile.get("bio") or "").strip()

    lines = [profile.get("name") or "Candidate"]
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    lines.extend(["", "SUMMARY"])
    if bio:
        lines.append(
            f"{bio.rstrip('.')} Bringing a practical, steady approach to {role} "
            f"opportunities with {company}, with focus on reliable delivery, "
            "clear communication, and continued growth."
        )
    else:
        lines.append(
            f"Adaptable early-career candidate ready to contribute to {role} "
            f"work at {company} through dependable execution, strong learning "
            "habits, and collaborative support."
        )

    lines.extend(["", "EDUCATION"])
    educations = profile.get("educations") or []
    if educations:
        for education in educations:
            school = education.get("school", "").strip() or "Education"
            degree = education.get("degree", "").strip()
            field = education.get("field_of_study", "").strip()
            location = education.get("location", "").strip()
            date_range = _format_date_range(
                education.get("start_date", "").strip(),
                education.get("end_date", "").strip(),
                bool(education.get("is_current")),
            )
            headline = " - ".join(
                part for part in [school, degree or field] if part
            )
            lines.append(headline or school)
            detail_line = ", ".join(
                part
                for part in [field if degree else "", location, date_range]
                if part
            )
            if detail_line:
                lines.append(detail_line)
            description = (education.get("description") or "").strip()
            if description:
                lines.append(description)
            lines.append("")
    else:
        lines.append(
            "Formal education details are available in the candidate profile."
        )
        lines.append("")

    lines.append("EXPERIENCE")
    experiences = profile.get("experiences") or []
    if experiences:
        for experience in experiences:
            title = experience.get("title", "").strip() or "Experience"
            company_name = experience.get("company", "").strip()
            location = experience.get("location", "").strip()
            date_range = _format_date_range(
                experience.get("start_date", "").strip(),
                experience.get("end_date", "").strip(),
                bool(experience.get("is_current")),
            )
            lines.append(
                " - ".join(part for part in [title, company_name] if part)
                or title
            )
            meta = " | ".join(part for part in [location, date_range] if part)
            if meta:
                lines.append(meta)
            description = (experience.get("description") or "").strip()
            if description:
                lines.append(
                    "- Supported project and team goals through "
                    f"{description.rstrip('.')}."
                )
            else:
                lines.append(
                    "- Contributed dependable support across assigned work "
                    "and shared team priorities."
                )
            lines.append("")
    else:
        lines.append(
            "- Building relevant experience through coursework, projects, "
            "and hands-on practice."
        )
        lines.append("")

    lines.append("SKILLS")
    if skills:
        lines.append(", ".join(skills))
    else:
        lines.append("Core skills are documented in the candidate profile.")

    return "\n".join(lines).strip()


def _build_third_local_rewritten_resume(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"
    skills = [skill.strip() for skill in (profile.get("skills") or []) if skill.strip()]
    bio = (profile.get("bio") or "").strip()

    lines = [profile.get("name") or "Candidate"]
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    lines.extend(["", "SUMMARY"])
    if bio:
        lines.append(
            f"{bio.rstrip('.')} Ready to support {role} opportunities at "
            f"{company} through practical problem-solving, dependable follow-through, "
            "and collaborative execution."
        )
    else:
        lines.append(
            f"Motivated candidate prepared to contribute to {role} work at "
            f"{company} with adaptability, accountability, and steady growth."
        )

    lines.extend(["", "EDUCATION"])
    educations = profile.get("educations") or []
    if educations:
        for education in educations:
            school = education.get("school", "").strip() or "Education"
            degree = education.get("degree", "").strip()
            field = education.get("field_of_study", "").strip()
            lines.append(" - ".join(part for part in [school, field or degree] if part) or school)
            detail_parts = [
                degree if field else "",
                education.get("location", "").strip(),
                _format_date_range(
                    education.get("start_date", "").strip(),
                    education.get("end_date", "").strip(),
                    bool(education.get("is_current")),
                ),
            ]
            detail_line = " | ".join(part for part in detail_parts if part)
            if detail_line:
                lines.append(detail_line)
            description = (education.get("description") or "").strip()
            if description:
                lines.append(description)
            lines.append("")
    else:
        lines.append("Education information is available in the candidate profile.")
        lines.append("")

    lines.append("EXPERIENCE")
    experiences = profile.get("experiences") or []
    if experiences:
        for experience in experiences:
            title = experience.get("title", "").strip() or "Experience"
            company_name = experience.get("company", "").strip()
            lines.append(
                " at ".join(part for part in [title, company_name] if part)
                or title
            )
            meta_parts = [
                experience.get("location", "").strip(),
                _format_date_range(
                    experience.get("start_date", "").strip(),
                    experience.get("end_date", "").strip(),
                    bool(experience.get("is_current")),
                ),
            ]
            meta_line = " | ".join(part for part in meta_parts if part)
            if meta_line:
                lines.append(meta_line)
            description = (experience.get("description") or "").strip()
            if description:
                lines.append(f"- Produced reliable work connected to {description.rstrip('.')}.")
            else:
                lines.append(
                    "- Supported priorities with consistency, organization, "
                    "and follow-through."
                )
            lines.append("")
    else:
        lines.append(
            "- Developing relevant experience through projects, coursework, "
            "and applied learning."
        )
        lines.append("")

    lines.append("SKILLS")
    if skills:
        lines.append(" / ".join(skills))
    else:
        lines.append("Relevant skills are documented in the candidate profile.")

    return "\n".join(lines).strip()


def _build_local_rewritten_cover_letter(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    name = profile.get("name") or "Candidate"
    company = job_context.get("company") or "your company"
    role = job_context.get("job_title") or "the role"
    location = job_context.get("location") or ""
    skills = ", ".join(profile.get("skills") or [])
    bio = (profile.get("bio") or "").strip()
    description = (job_context.get("description") or "").strip()
    requirements = (job_context.get("requirements") or "").strip()
    extra_context = (job_context.get("additional_context") or "").strip()
    first_experience = (profile.get("experiences") or [{}])[0]
    first_education = (profile.get("educations") or [{}])[0]

    def _continuation_sentence(text: str) -> str:
        cleaned = text.strip()
        if not cleaned:
            return ""
        cleaned = re.sub(r"^I\s+", "", cleaned, flags=re.IGNORECASE)
        if len(cleaned) > 1:
            cleaned = cleaned[0].lower() + cleaned[1:]
        return cleaned.rstrip(".")

    opening = (
        f"I am writing to apply for the {role} role at {company}."
        if not location
        else (
            f"I am writing to apply for the {role} role at {company} "
            f"in {location}."
        )
    )

    lines = [
        f"Dear Hiring Team at {company},",
        "",
        opening,
        "",
    ]

    if bio:
        lines.append(
            f"{bio} What draws me to this opportunity is the chance to "
            "apply that background in a role where thoughtful execution "
            "and steady improvement matter."
        )
    else:
        lines.append(
            "This opportunity stands out to me because it offers the kind "
            "of work where curiosity, consistency, and clear communication "
            "can make a real contribution."
        )
    lines.append("")

    if first_experience and any(first_experience.values()):
        experience_paragraph = (
            f"In my work as {first_experience.get('title', 'a contributor')} at "
            f"{first_experience.get('company', 'a previous organization')}, "
            "I developed a stronger ability to manage responsibilities "
            "carefully, collaborate with others, and produce dependable "
            "results."
        )
        experience_description = (first_experience.get("description") or "").strip()
        if experience_description:
            experience_paragraph = (
                f"{experience_paragraph} That experience included work "
                f"where I {_continuation_sentence(experience_description)}."
            )
        lines.append(experience_paragraph)
        lines.append("")

    if first_education and any(first_education.values()):
        education_paragraph = (
            f"My academic experience in "
            f"{first_education.get('field_of_study', 'my field')} at "
            f"{first_education.get('school', 'school')} further "
            "strengthened my ability to learn quickly and approach new "
            "challenges with discipline."
        )
        education_description = (first_education.get("description") or "").strip()
        if education_description:
            education_paragraph = (
                f"{education_paragraph} {education_description.rstrip('.')}."
            )
        lines.append(education_paragraph)
        lines.append("")

    if skills:
        lines.append(
            f"I would also bring strengths in {skills}, along with a "
            "practical mindset and a strong willingness to keep learning "
            "in support of the team."
        )
        lines.append("")

    if requirements or description or extra_context:
        lines.append(
            "I am especially interested in the role's emphasis on "
            f"{requirements or description or extra_context}, and I would "
            "value the opportunity to contribute in a way that supports "
            "those priorities."
        )
        lines.append("")

    lines.extend(
        [
            "Thank you for your time and consideration. I would welcome "
            f"the opportunity to discuss how my background and interest "
            f"in {role} can support {company}.",
            "",
            "Sincerely,",
            name,
        ]
    )

    return "\n".join(lines).strip()


def _build_alternate_local_rewritten_cover_letter(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    name = profile.get("name") or "Candidate"
    company = job_context.get("company") or "your company"
    role = job_context.get("job_title") or "the role"
    location = job_context.get("location") or ""
    bio = (profile.get("bio") or "").strip()
    skills = ", ".join(profile.get("skills") or [])
    description = (
        job_context.get("requirements")
        or job_context.get("description")
        or job_context.get("additional_context")
        or ""
    ).strip()
    first_experience = (profile.get("experiences") or [{}])[0]
    first_education = (profile.get("educations") or [{}])[0]

    opening = f"I am eager to be considered for the {role} role at {company}"
    if location:
        opening = f"{opening} in {location}"
    opening = f"{opening}."

    lines = [
        f"Dear Hiring Team at {company},",
        "",
        opening,
        "",
    ]

    if bio:
        lines.append(
            f"{bio.rstrip('.')} This role is especially appealing because it offers "
            "the opportunity to apply that foundation in a setting that values "
            "careful work, growth, and collaboration."
        )
        lines.append("")

    if first_experience and any(first_experience.values()):
        title = first_experience.get("title", "a previous role")
        employer = first_experience.get("company", "a previous organization")
        exp_description = (first_experience.get("description") or "").strip()
        paragraph = (
            f"My experience as {title} at {employer} strengthened my ability to "
            "follow through on responsibilities, work effectively with others, "
            "and contribute dependable results."
        )
        if exp_description:
            paragraph = f"{paragraph} In that work, I {exp_description.rstrip('.')}."
        lines.append(paragraph)
        lines.append("")

    if first_education and any(first_education.values()):
        school = first_education.get("school", "school")
        field = first_education.get("field_of_study", "my field")
        paragraph = (
            f"My academic background in {field} at {school} also helped me build "
            "discipline, adaptability, and a thoughtful approach to new challenges."
        )
        edu_description = (first_education.get("description") or "").strip()
        if edu_description:
            paragraph = f"{paragraph} {edu_description.rstrip('.')}."
        lines.append(paragraph)
        lines.append("")

    if skills:
        lines.append(
            f"I would bring strengths in {skills}, along with a practical mindset "
            "and a genuine willingness to keep learning in support of your team."
        )
        lines.append("")

    if description:
        lines.append(
            f"I am particularly interested in the role's focus on {description}, "
            "and I would value the chance to contribute in a way that aligns with "
            "those priorities."
        )
        lines.append("")

    lines.extend(
        [
            f"Thank you for considering my application. I would welcome the chance "
            f"to discuss how my background can support {company} in this {role} role.",
            "",
            "Sincerely,",
            name,
        ]
    )

    return "\n".join(lines).strip()


def _build_third_local_rewritten_cover_letter(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    name = profile.get("name") or "Candidate"
    company = job_context.get("company") or "your company"
    role = job_context.get("job_title") or "the role"
    location = job_context.get("location") or ""
    bio = (profile.get("bio") or "").strip()
    skills = ", ".join(profile.get("skills") or [])
    focus = (
        job_context.get("requirements")
        or job_context.get("description")
        or job_context.get("additional_context")
        or ""
    ).strip()
    first_experience = (profile.get("experiences") or [{}])[0]

    opening = f"I am pleased to submit my application for the {role} role at {company}"
    if location:
        opening = f"{opening} in {location}"
    opening = f"{opening}."

    lines = [
        f"Dear Hiring Team at {company},",
        "",
        opening,
        "",
    ]

    if bio:
        lines.append(
            f"{bio.rstrip('.')} I am drawn to this opportunity because it "
            "would allow me to apply that background in a role that values "
            "thoughtful work and steady improvement."
        )
        lines.append("")

    if first_experience and any(first_experience.values()):
        title = first_experience.get("title", "a prior role")
        employer = first_experience.get("company", "a previous organization")
        description = (first_experience.get("description") or "").strip()
        paragraph = (
            f"During my time as {title} at {employer}, I strengthened my ability to "
            "communicate clearly, stay organized, and contribute dependable work."
        )
        if description:
            paragraph = f"{paragraph} That experience included {description.rstrip('.')}."
        lines.append(paragraph)
        lines.append("")

    if skills:
        lines.append(
            f"I would bring strengths in {skills}, along with a practical approach "
            "to learning quickly and supporting team goals."
        )
        lines.append("")

    if focus:
        lines.append(
            f"I am also encouraged by the role's focus on {focus}, and I would welcome "
            "the chance to contribute in a way that supports those priorities."
        )
        lines.append("")

    lines.extend(
        [
            f"Thank you for your time and consideration. I would appreciate the opportunity "
            f"to discuss how I can contribute to {company} in this {role} position.",
            "",
            "Sincerely,",
            name,
        ]
    )

    return "\n".join(lines).strip()


def _select_distinct_rewrite(cleaned: str, candidates: list[str]) -> str:
    for candidate in candidates:
        if _normalized_text(candidate) != _normalized_text(cleaned):
            return candidate
    return candidates[-1]


def _extract_resume_section_text(resume_text: str, section_name: str) -> str:
    lines = resume_text.splitlines()
    target = section_name.upper()
    current_section = None
    collected = []

    for raw_line in lines:
        stripped = raw_line.strip()
        if not stripped:
            if current_section == target and collected:
                collected.append("")
            continue

        uppercase = stripped.upper()
        if uppercase in {"PROFESSIONAL SUMMARY", "SUMMARY", "EDUCATION", "EXPERIENCE", "SKILLS"}:
            current_section = uppercase
            continue

        if current_section == target:
            collected.append(stripped)

    return "\n".join(line for line in collected).strip()


def _build_local_shortened_resume(
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    role = job_context.get("job_title") or "the target role"
    company = job_context.get("company") or "the company"
    skills = [skill.strip() for skill in (profile.get("skills") or []) if skill.strip()]
    bio = (profile.get("bio") or "").strip()

    lines = [profile.get("name") or "Candidate"]
    contact_line = _build_contact_line(profile)
    if contact_line:
        lines.append(contact_line)

    lines.extend(["", "PROFESSIONAL SUMMARY"])
    if bio:
        lines.append(
            f"{bio.rstrip('.')} Prepared to contribute in {role} opportunities at "
            f"{company}."
        )
    else:
        lines.append(
            f"Early-career candidate prepared to contribute in {role} "
            f"opportunities at {company}."
        )

    lines.extend(["", "EDUCATION"])
    educations = profile.get("educations") or []
    if educations:
        education = educations[0]
        school = education.get("school", "").strip() or "Education"
        degree = education.get("degree", "").strip()
        field = education.get("field_of_study", "").strip()
        lines.append(school)
        if degree and field:
            lines.append(f"{degree} in {field}")
        elif degree or field:
            lines.append(degree or field)
    else:
        lines.append("Education details available upon request.")

    lines.extend(["", "EXPERIENCE"])
    experiences = profile.get("experiences") or []
    if experiences:
        experience = experiences[0]
        title = experience.get("title", "").strip() or "Experience"
        company_name = experience.get("company", "").strip()
        header = " at ".join(part for part in [title, company_name] if part)
        lines.append(header or title)
        description = (experience.get("description") or "").strip()
        if description:
            lines.append(f"- {description.rstrip('.')}.")
        else:
            lines.append("- Relevant experience available in the candidate profile.")
    else:
        lines.append("- Additional experience details available upon request.")

    lines.extend(["", "SKILLS"])
    if skills:
        lines.append(", ".join(skills[:6]))
    else:
        lines.append("Skills available upon request.")

    return "\n".join(lines).strip()


def _resume_is_too_short(resume_text: str) -> bool:
    normalized = resume_text.strip()
    if len(normalized) < 280:
        return True

    required_sections = ["PROFESSIONAL SUMMARY", "EDUCATION", "EXPERIENCE", "SKILLS"]
    uppercase_text = normalized.upper()
    return any(section not in uppercase_text for section in required_sections)


def _cover_letter_is_too_short(cover_letter_text: str) -> bool:
    normalized = cover_letter_text.strip()
    if len(normalized) < 350:
        return True

    required_phrases = ["DEAR", "SINCERELY"]
    uppercase_text = normalized.upper()
    return any(phrase not in uppercase_text for phrase in required_phrases)


def _normalize_cover_letter_text(text: str) -> str:
    paragraphs = []
    current_lines = []

    for raw_line in text.splitlines():
        line = " ".join(raw_line.split())
        if not line:
            if current_lines:
                paragraphs.append(" ".join(current_lines).strip())
                current_lines = []
            continue
        current_lines.append(line)

    if current_lines:
        paragraphs.append(" ".join(current_lines).strip())

    normalized = "\n\n".join(paragraphs).strip()
    normalized = re.sub(r"\bI\s+i\b", "I", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\bI\s+I\b", "I", normalized)
    normalized = re.sub(r"\s+([,.!?;:])", r"\1", normalized)
    normalized = re.sub(
        r"Sincerely,\s+([^\n]+)$",
        lambda match: f"Sincerely,\n{match.group(1).strip().rstrip('.')}.",
        normalized,
        flags=re.IGNORECASE,
    )
    return normalized


def _build_local_improved_draft(
    current_draft: str,
    action: str,
    document_type: str,
    profile: Dict[str, Any],
    job_context: Dict[str, str],
) -> str:
    cleaned = current_draft.strip()
    if not cleaned:
        return cleaned

    if action == "rewrite":
        if document_type == "cover_letter":
            improved = _select_distinct_rewrite(
                _normalize_cover_letter_text(cleaned),
                [
                    _normalize_cover_letter_text(
                        _build_local_rewritten_cover_letter(profile, job_context)
                    ),
                    _normalize_cover_letter_text(
                        _build_alternate_local_rewritten_cover_letter(profile, job_context)
                    ),
                    _normalize_cover_letter_text(
                        _build_third_local_rewritten_cover_letter(profile, job_context)
                    ),
                ],
            )
        else:
            improved = _select_distinct_rewrite(
                cleaned,
                [
                    _build_local_rewritten_resume(profile, job_context),
                    _build_alternate_local_rewritten_resume(profile, job_context),
                    _build_third_local_rewritten_resume(profile, job_context),
                ],
            )
        return improved

    if action == "professional":
        if document_type == "cover_letter":
            improved = _build_local_cover_letter_improvement(
                profile,
                job_context,
                "professional",
            )
        else:
            improved = _build_local_resume_draft(profile, job_context)
        return improved

    if action == "shorten":
        if document_type == "cover_letter":
            return _build_local_cover_letter_improvement(
                profile,
                job_context,
                "shorten",
            )
        return _build_local_shortened_resume(profile, job_context)

    if action == "expand":
        if document_type == "cover_letter":
            improved = _build_stronger_expanded_cover_letter(
                current_draft,
                profile,
                job_context,
            )
            return improved
        return _build_local_expanded_resume(profile, job_context)

    return cleaned


def _normalized_text(value: str) -> str:
    return " ".join(value.lower().split())


def _text_change_ratio(source_text: str, updated_text: str) -> float:
    return 1 - SequenceMatcher(
        None,
        _normalized_text(source_text),
        _normalized_text(updated_text),
    ).ratio()


def _is_improved_draft_usable(
    current_draft: str,
    improved_draft: str,
    action: str,
    document_type: str,
) -> bool:
    normalized = improved_draft.strip()
    if not normalized:
        return False

    if _normalized_text(current_draft) == _normalized_text(improved_draft):
        return False

    change_ratio = _text_change_ratio(current_draft, improved_draft)
    if action == "rewrite" and change_ratio < 0.3:
        return False
    if action == "professional" and change_ratio < 0.24:
        return False
    if (
        document_type == "cover_letter"
        and action in {"rewrite", "professional"}
        and change_ratio < 0.22
    ):
        return False
    if action == "expand" and (
        change_ratio < 0.2
        or len(normalized) <= int(len(current_draft.strip()) * 1.2)
    ):
        return False
    if action == "shorten" and len(normalized) >= len(current_draft.strip()):
        return False

    if document_type == "resume" and action == "shorten":
        current_summary = _extract_resume_section_text(current_draft, "SUMMARY")
        improved_summary = _extract_resume_section_text(improved_draft, "SUMMARY")
        if current_summary and improved_summary and len(improved_summary) >= len(current_summary):
            return False

    minimum_length = 80 if action == "shorten" else max(120, int(len(current_draft.strip()) * 0.55))
    if len(normalized) < minimum_length:
        return False

    uppercase_text = normalized.upper()
    if document_type == "resume":
        required_resume_markers = ["SUMMARY", "EDUCATION", "EXPERIENCE"]
        return all(marker in uppercase_text for marker in required_resume_markers)

    if action == "expand":
        paragraph_count = len([p for p in normalized.split("\n\n") if p.strip()])
        current_paragraph_count = len(
            [p for p in current_draft.strip().split("\n\n") if p.strip()]
        )
        if paragraph_count < max(5, current_paragraph_count + 1):
            return False

    return "DEAR" in uppercase_text and "SINCERELY" in uppercase_text


def _extract_resume_text(response_json: Dict[str, Any]) -> str:
    candidates = response_json.get("candidates") or []
    for candidate in candidates:
        content = candidate.get("content") or {}
        parts = content.get("parts") or []
        text_chunks = [part.get("text", "") for part in parts if part.get("text")]
        combined = "\n".join(chunk.strip() for chunk in text_chunks if chunk.strip()).strip()
        if combined:
            return combined
    return ""


def _format_retry_delay(details: list) -> str:
    for detail in details:
        if detail.get("@type") == "type.googleapis.com/google.rpc.RetryInfo":
            retry_delay = detail.get("retryDelay")
            if retry_delay:
                return retry_delay.rstrip("s")
    return ""


def _friendly_gemini_error(response: httpx.Response) -> str:
    try:
        error_payload = response.json().get("error", {})
    except ValueError:
        return "Gemini request failed. Please try again."

    status = error_payload.get("status", "")
    message = error_payload.get("message", "")
    details = error_payload.get("details") or []

    if status == "RESOURCE_EXHAUSTED":
        retry_after = _format_retry_delay(details)
        if retry_after:
            return (
                "Gemini quota is exhausted right now. "
                "Please retry in about "
                f"{retry_after} seconds or check your Gemini quota "
                "and billing."
            )
        return (
            "Gemini quota is exhausted right now. Please retry later "
            "or check your Gemini quota and billing."
        )

    if status == "INVALID_ARGUMENT" and "API key not valid" in message:
        return (
            "Your Gemini API key is invalid. Update GEMINI_API_KEY "
            "in the repo root .env file and restart the backend."
        )

    if message:
        return f"Gemini request failed: {message}"

    return "Gemini request failed. Please try again."


def _generate_text_with_gemini(prompt: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured in the environment.",
        )

    url = f"{GEMINI_API_URL}/{GEMINI_MODEL}:generateContent"
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": prompt,
                    }
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.4,
            "topP": 0.9,
            "maxOutputTokens": 1200,
            "responseMimeType": "text/plain",
        },
    }

    try:
        with httpx.Client(timeout=30.0) as client:
            response = client.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                json=payload,
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=_friendly_gemini_error(exc.response))
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Gemini request failed: {exc}")

    generated_text = _extract_resume_text(response.json())
    if not generated_text:
        raise HTTPException(
            status_code=502,
            detail="Gemini did not return a usable draft.",
        )
    return generated_text
