import json
import os
from typing import Any, Dict

import httpx
from fastapi import APIRouter, Depends, HTTPException

from app import config
from app.auth_utils import get_current_user
from app.schemas import ResumeDraftRequest, ResumeDraftResponse


router = APIRouter(prefix="/documents", tags=["documents"])

GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models"
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")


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
            "additional_context": (job.get("contact_notes") or "").strip(),
        }

    context = {
        "job_title": payload.job_title.strip(),
        "company": payload.company.strip(),
        "location": payload.location.strip(),
        "description": payload.description.strip(),
        "requirements": payload.requirements.strip(),
        "additional_context": payload.additional_context.strip(),
    }

    if not context["job_title"] or not context["company"]:
        raise HTTPException(
            status_code=400,
            detail="Provide a job title and company, or select a tracked job.",
        )

    return context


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


def _resume_is_too_short(resume_text: str) -> bool:
    normalized = resume_text.strip()
    if len(normalized) < 280:
        return True

    required_sections = ["PROFESSIONAL SUMMARY", "EDUCATION", "EXPERIENCE", "SKILLS"]
    uppercase_text = normalized.upper()
    return any(section not in uppercase_text for section in required_sections)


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


def _generate_resume_with_gemini(prompt: str) -> str:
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

    resume_text = _extract_resume_text(response.json())
    if not resume_text:
        raise HTTPException(
            status_code=502,
            detail="Gemini did not return a usable resume draft.",
        )
    return resume_text


@router.post("/resume-draft", response_model=ResumeDraftResponse)
def generate_resume_draft(
    payload: ResumeDraftRequest,
    current_user: str = Depends(get_current_user),
):
    profile = _get_profile_for_user(current_user)
    job_context = _get_job_context(payload, current_user)
    prompt = _build_resume_prompt(profile, job_context)
    resume_draft = _generate_resume_with_gemini(prompt)
    if _resume_is_too_short(resume_draft):
        resume_draft = _build_local_resume_draft(profile, job_context)

    return ResumeDraftResponse(
        resume_draft=resume_draft,
        based_on_job=job_context,
        profile_snapshot={
            "name": profile.get("name", ""),
            "skills_count": len(profile.get("skills") or []),
            "experience_count": len(profile.get("experiences") or []),
            "education_count": len(profile.get("educations") or []),
        },
    )
