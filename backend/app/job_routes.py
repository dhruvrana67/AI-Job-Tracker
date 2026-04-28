from datetime import date, datetime, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app import config
from app import ai_helpers
from app.api_utils import require_owned_record
from app.auth_utils import get_current_user
from app.document_library import serialize_document, utc_now_iso
from app.schemas import (
    CompanyResearchRequest,
    CompanyResearchNotesRequest,
    CompanyResearchResponse,
    DashboardMetricsResponse,
    InterviewPrepRequest,
    InterviewPrepResponse,
    Job,
    JobPosting,
)

router = APIRouter()

INTERNSHIPS_URL = (
    "https://raw.githubusercontent.com/"
    "SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json"
)
NEW_GRAD_URL = (
    "https://raw.githubusercontent.com/"
    "SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json"
)
POSTINGS_CACHE_TTL_SECONDS = 60 * 30

postings_cache: List[JobPosting] = []
postings_cache_loaded_at: Optional[datetime] = None

RESPONSE_RECEIVED_STAGES = {"Interviewing", "Offer", "Rejected"}
STAGES_AFTER_APPLIED = {"Applied", "Interviewing", "Offer", "Rejected"}
STAGES_AFTER_INTERVIEW = {"Interviewing", "Offer", "Rejected"}


def default_response_status_for_stage(
        stage: str, response_status: Optional[str]) -> str:
    if response_status not in (None, ""):
        return response_status

    if stage == "Applied":
        return "Awaiting Response"

    if stage in {"Interviewing", "Offer", "Rejected"}:
        return "Responded"

    return "Not tracked"


def _as_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(str(v).strip() for v in value if str(v).strip())
    return str(value).strip()


def _normalize_listing(
        item: dict,
        source: str,
        fallback_id: int) -> JobPosting:
    source_label = "Internships" if source == "internships" else "New Grad"
    raw_id = item.get("id")
    posting_id = (
        f"{source}-{raw_id}" if raw_id is not None else f"{source}-{fallback_id}")

    company = _as_text(item.get("company_name") or item.get("company"))
    location = _as_text(
        item.get("location") or item.get("locations") or item.get("place")
    )
    description = _as_text(item.get("description") or item.get("notes"))
    salary_range = _as_text(item.get("salary_range") or item.get(
        "salary") or item.get("compensation"))
    job_type = _as_text(item.get("terms") or item.get(
        "job_type") or item.get("employment_type"))
    apply_url = _as_text(
        item.get("url") or item.get("application_url") or item.get("apply_url")
    )
    category = _as_text(item.get("category"))

    return JobPosting(
        id=posting_id,
        title=_as_text(item.get("title")) or "Untitled Role",
        company=company or "Unknown Company",
        location=location,
        description=description,
        salary_range=salary_range,
        job_type=job_type,
        apply_url=apply_url,
        category=category,
        source=source,
        source_label=source_label,
    )


def _normalize_response_tracking(data: dict) -> dict:
    normalized = dict(data)
    stage = (normalized.get("stage") or "").strip()
    response_status = (normalized.get("response_status") or "").strip()
    response_date = (normalized.get("response_date") or "").strip()

    if stage in RESPONSE_RECEIVED_STAGES:
        if not response_status:
            normalized["response_status"] = "Responded"
    elif stage == "Applied":
        if not response_status:
            normalized["response_status"] = "Awaiting Response"
    else:
        if not response_status:
            normalized["response_status"] = ""
        if not response_date:
            normalized["response_date"] = ""

    return normalized


def _normalize_optional_job_dates(data: dict) -> dict:
    normalized = dict(data)
    for field_name in ("deadline", "interview_date", "follow_up_date", "reminder_date"):
        if normalized.get(field_name) == "":
            normalized[field_name] = None
    return normalized


def _apply_stage_transition_defaults(old_job_data: dict, data: dict) -> dict:
    normalized = dict(data)
    old_stage = (old_job_data.get("stage") or "").strip()
    new_stage = (normalized.get("stage") or "").strip()
    if not new_stage or old_stage == new_stage:
        return normalized

    today = date.today().isoformat()

    old_activity_date = (old_job_data.get("activity_date") or "").strip()
    new_activity_date = (normalized.get("activity_date") or "").strip()
    if old_stage == "Saved" and new_stage in STAGES_AFTER_APPLIED:
        if new_activity_date == old_activity_date:
            normalized["activity_date"] = today

    old_interview_date = old_job_data.get("interview_date")
    new_interview_date = normalized.get("interview_date")
    if (
        new_stage == "Interviewing"
        and not new_interview_date
        and old_interview_date == new_interview_date
    ):
        normalized["interview_date"] = today

    old_response_date = (old_job_data.get("response_date") or "").strip()
    new_response_date = (normalized.get("response_date") or "").strip()
    if new_stage in RESPONSE_RECEIVED_STAGES and not new_response_date:
        if new_response_date == old_response_date:
            normalized["response_date"] = today

    return normalized


def _is_archived(job: dict) -> bool:
    return bool(job.get("is_archived"))


def _parse_dt(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None

    candidate = str(value).strip()
    if not candidate:
        return None

    try:
        if candidate.endswith("Z"):
            candidate = candidate.replace("Z", "+00:00")
        parsed = datetime.fromisoformat(candidate)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except ValueError:
        try:
            parsed = datetime.strptime(candidate, "%Y-%m-%d")
            return parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            return None


def _average_days(values: List[float]) -> float:
    if not values:
        return 0.0
    return round(sum(values) / len(values), 1)


def _days_between(start: Optional[datetime], end: Optional[datetime]) -> Optional[float]:
    if not start or not end:
        return None
    return max((end - start).total_seconds() / 86400, 0.0)


def _job_stage_sequence(job: dict, job_events: List[dict]) -> List[tuple[str, datetime]]:
    stage_events = [
        event for event in job_events
        if event.get("event_type") == "STAGE_CHANGE"
    ]
    stage_events = sorted(
        stage_events,
        key=lambda event: event.get("created_at") or "",
    )

    base_timestamp = (
        _parse_dt(job.get("created_at"))
        or _parse_dt(job.get("activity_date"))
        or _parse_dt(job.get("updated_at"))
        or datetime.now(timezone.utc)
    )

    if not stage_events:
        current_stage = (job.get("stage") or "").strip()
        return [(current_stage, base_timestamp)] if current_stage else []

    sequence: List[tuple[str, datetime]] = []
    first_old_stage = (stage_events[0].get("old_stage") or "").strip()
    if first_old_stage:
        sequence.append((first_old_stage, base_timestamp))

    for event in stage_events:
        stage = (event.get("new_stage") or "").strip()
        if not stage:
            continue
        event_time = _parse_dt(event.get("created_at")) or base_timestamp
        if not sequence or sequence[-1][0] != stage:
            sequence.append((stage, event_time))

    current_stage = (job.get("stage") or "").strip()
    if current_stage and (not sequence or sequence[-1][0] != current_stage):
        sequence.append(
            (
                current_stage,
                _parse_dt(job.get("updated_at")) or datetime.now(timezone.utc),
            )
        )

    return sequence


def _build_stage_first_seen(
    job: dict,
    sequence: List[tuple[str, datetime]],
) -> dict[str, datetime]:
    stage_first_seen: dict[str, datetime] = {}
    for stage, started_at in sequence:
        if stage and stage not in stage_first_seen:
            stage_first_seen[stage] = started_at

    current_stage = (job.get("stage") or "").strip()
    created_at = _parse_dt(job.get("created_at"))
    activity_at = _parse_dt(job.get("activity_date"))
    interview_at = _parse_dt(job.get("interview_date"))
    response_at = _parse_dt(job.get("response_date"))
    updated_at = _parse_dt(job.get("updated_at")) or datetime.now(timezone.utc)

    if "Applied" not in stage_first_seen and current_stage in STAGES_AFTER_APPLIED and activity_at:
        stage_first_seen["Applied"] = activity_at

    applied_at = stage_first_seen.get("Applied")
    if "Saved" not in stage_first_seen and applied_at and created_at and created_at <= applied_at:
        stage_first_seen["Saved"] = created_at

    if (
        "Interviewing" not in stage_first_seen
        and current_stage in STAGES_AFTER_INTERVIEW
        and interview_at
    ):
        baseline = stage_first_seen.get("Applied")
        if not baseline or interview_at >= baseline:
            stage_first_seen["Interviewing"] = interview_at

    if "Offer" not in stage_first_seen and current_stage == "Offer":
        stage_first_seen["Offer"] = response_at or updated_at

    if current_stage == "Offer":
        baseline = stage_first_seen.get("Interviewing") or stage_first_seen.get("Applied")
        offer_at = response_at or updated_at
        existing_offer_at = stage_first_seen.get("Offer")
        if offer_at and baseline and (not existing_offer_at or existing_offer_at < baseline):
            stage_first_seen["Offer"] = offer_at

    if "Rejected" not in stage_first_seen and current_stage == "Rejected":
        stage_first_seen["Rejected"] = response_at or updated_at

    if current_stage == "Rejected":
        baseline = stage_first_seen.get("Interviewing") or stage_first_seen.get("Applied")
        rejected_at = response_at or updated_at
        existing_rejected_at = stage_first_seen.get("Rejected")
        if (
            rejected_at
            and baseline
            and (not existing_rejected_at or existing_rejected_at < baseline)
        ):
            stage_first_seen["Rejected"] = rejected_at

    return stage_first_seen


def _build_stage_conversion(visited_stages: set[str]) -> dict:
    saved_or_better = {"Saved", "Applied", "Interviewing", "Offer", "Rejected"}
    applied_or_better = {"Applied", "Interviewing", "Offer", "Rejected"}
    interviewed_or_better = {"Interviewing", "Offer", "Rejected"}

    return {
        "saved_to_applied_base": bool(visited_stages & saved_or_better),
        "saved_to_applied_done": bool(visited_stages & applied_or_better),
        "applied_to_interview_base": bool(visited_stages & applied_or_better),
        "applied_to_interview_done": bool(visited_stages & interviewed_or_better),
        "interview_to_offer_base": "Interviewing" in visited_stages or "Offer" in visited_stages,
        "interview_to_offer_done": "Offer" in visited_stages,
    }


def _build_dashboard_metrics(jobs: List[dict], job_events: List[dict]) -> dict:
    archived_count = len([job for job in jobs if _is_archived(job)])
    jobs = [job for job in jobs if not _is_archived(job)]
    counts = {
        "total": len(jobs),
        "saved": 0,
        "applied": 0,
        "interviewing": 0,
        "offers": 0,
        "rejected": 0,
        "archived": archived_count,
    }

    for job in jobs:
        stage = (job.get("stage") or "").strip()
        if stage == "Saved":
            counts["saved"] += 1
        elif stage == "Applied":
            counts["applied"] += 1
        elif stage == "Interviewing":
            counts["interviewing"] += 1
        elif stage == "Offer":
            counts["offers"] += 1
        elif stage == "Rejected":
            counts["rejected"] += 1

    active_pipeline = [
        job for job in jobs if (job.get("stage") or "").strip() != "Saved"
    ]
    responded_jobs = [
        job
        for job in active_pipeline
        if (job.get("response_status") or "").strip() == "Responded"
        or (job.get("stage") or "").strip() in RESPONSE_RECEIVED_STAGES
    ]
    awaiting_response = [
        job for job in active_pipeline if job not in responded_jobs
    ]

    response_rate = (
        round((len(responded_jobs) / len(active_pipeline)) * 100)
        if active_pipeline
        else 0
    )

    stage_events_by_job: dict[int, List[dict]] = {}
    for event in job_events:
        job_id = event.get("job_id")
        if job_id is None:
            continue
        stage_events_by_job.setdefault(job_id, []).append(event)

    conversion_counts = {
        "saved_to_applied": {"completed": 0, "total": 0},
        "applied_to_interview": {"completed": 0, "total": 0},
        "interview_to_offer": {"completed": 0, "total": 0},
    }
    velocity_samples = {
        "saved_to_applied": [],
        "applied_to_interview": [],
        "interview_to_offer": [],
        "response_time": [],
    }
    time_in_stage_samples = {
        "Saved": [],
        "Applied": [],
        "Interviewing": [],
        "Offer": [],
        "Rejected": [],
    }

    for job in jobs:
        sequence = _job_stage_sequence(job, stage_events_by_job.get(job.get("id"), []))
        visited_stages = {stage for stage, _ in sequence if stage}
        conversion_flags = _build_stage_conversion(visited_stages)

        if conversion_flags["saved_to_applied_base"]:
            conversion_counts["saved_to_applied"]["total"] += 1
        if conversion_flags["saved_to_applied_done"]:
            conversion_counts["saved_to_applied"]["completed"] += 1

        if conversion_flags["applied_to_interview_base"]:
            conversion_counts["applied_to_interview"]["total"] += 1
        if conversion_flags["applied_to_interview_done"]:
            conversion_counts["applied_to_interview"]["completed"] += 1

        if conversion_flags["interview_to_offer_base"]:
            conversion_counts["interview_to_offer"]["total"] += 1
        if conversion_flags["interview_to_offer_done"]:
            conversion_counts["interview_to_offer"]["completed"] += 1

        stage_first_seen = _build_stage_first_seen(job, sequence)
        for index, (stage, stage_started_at) in enumerate(sequence):

            next_timestamp = (
                sequence[index + 1][1]
                if index + 1 < len(sequence)
                else _parse_dt(job.get("updated_at")) or datetime.now(timezone.utc)
            )
            duration = max((next_timestamp - stage_started_at).total_seconds(), 0)
            if stage in time_in_stage_samples:
                time_in_stage_samples[stage].append(duration / 86400)

        if "Saved" in stage_first_seen and "Applied" in stage_first_seen:
            days = _days_between(stage_first_seen["Saved"], stage_first_seen["Applied"])
            if days is not None:
                velocity_samples["saved_to_applied"].append(days)
        if "Applied" in stage_first_seen and "Interviewing" in stage_first_seen:
            days = _days_between(
                stage_first_seen["Applied"],
                stage_first_seen["Interviewing"],
            )
            if days is not None:
                velocity_samples["applied_to_interview"].append(days)
        if "Interviewing" in stage_first_seen and "Offer" in stage_first_seen:
            days = _days_between(
                stage_first_seen["Interviewing"],
                stage_first_seen["Offer"],
            )
            if days is not None:
                velocity_samples["interview_to_offer"].append(days)

        response_start = (
            stage_first_seen.get("Applied")
            or _parse_dt(job.get("created_at"))
            or _parse_dt(job.get("activity_date"))
        )
        response_end = _parse_dt(job.get("response_date"))
        if not response_end and (job.get("stage") or "").strip() in RESPONSE_RECEIVED_STAGES:
            response_end = _parse_dt(job.get("updated_at"))
        days = _days_between(response_start, response_end)
        if days is not None:
            velocity_samples["response_time"].append(days)

    stage_conversion = {}
    for key, value in conversion_counts.items():
        total = value["total"]
        completed = value["completed"]
        stage_conversion[key] = {
            "completed": completed,
            "total": total,
            "rate": round((completed / total) * 100) if total else 0,
        }

    velocity = {
        "saved_to_applied_avg_days": _average_days(velocity_samples["saved_to_applied"]),
        "applied_to_interview_avg_days": _average_days(velocity_samples["applied_to_interview"]),
        "interview_to_offer_avg_days": _average_days(velocity_samples["interview_to_offer"]),
        "response_avg_days": _average_days(velocity_samples["response_time"]),
        "time_in_stage": {
            stage: _average_days(samples)
            for stage, samples in time_in_stage_samples.items()
        },
    }

    return {
        "stage_counts": counts,
        "response_tracking": {
            "active_pipeline": len(active_pipeline),
            "responded": len(responded_jobs),
            "awaiting_response": len(awaiting_response),
            "response_rate": response_rate,
        },
        "velocity": velocity,
        "stage_conversion": stage_conversion,
        "total_jobs": counts["total"],
        "saved": counts["saved"],
        "applied": counts["applied"],
        "interviewing": counts["interviewing"],
        "offers": counts["offers"],
        "rejected": counts["rejected"],
        "responded": len(responded_jobs),
        "response_rate": response_rate,
    }


def _build_local_company_research(job: dict, prompt_context: str) -> str:
    company = (job.get("company") or "the company").strip()
    title = (job.get("title") or "the role").strip()
    location = (job.get("location") or "the listed location").strip()
    details = (job.get("job_details") or "").strip()
    requirements = (job.get("job_requirements") or "").strip()
    context = prompt_context.strip() or "No extra context was provided."

    bullets = [
        f"Role target: {title} at {company} in {location}.",
        (
            "Signals to validate: business model, current priorities, team "
            "structure, and how this role contributes to delivery."
        ),
        f"User context to keep in mind: {context}",
    ]
    if details:
        bullets.append(f"Posting summary: {details[:280]}")
    if requirements:
        bullets.append(f"Requirements worth mapping to experience: {requirements[:280]}")

    questions = [
        f"What problems is {company} likely hiring this {title} to solve in the next 6-12 months?",
        "Which skills from the posting look mission-critical versus nice-to-have?",
        "What examples from past work best show ownership, pace, and collaboration?",
        "Which thoughtful questions would show preparation during the interview?",
    ]

    talking_points = [
        "Connect one prior project to the job's main responsibilities.",
        "Show how you learn new tools quickly when requirements shift.",
        "Highlight ownership, follow-through, and communication under deadlines.",
    ]

    lines = [
        "Company Research Notes",
        "",
        "Snapshot",
    ]
    lines.extend(f"- {bullet}" for bullet in bullets)
    lines.extend(
        [
            "",
            "Interview Talking Points",
        ]
    )
    lines.extend(f"- {point}" for point in talking_points)
    lines.extend(
        [
            "",
            "Questions To Investigate",
        ]
    )
    lines.extend(f"- {question}" for question in questions)
    return "\n".join(lines)


def _generate_company_research_notes(job: dict, prompt_context: str) -> str:
    prompt = (
        "Create concise company research notes for an interview candidate.\n"
        "Return plain text only.\n"
        "Use sections titled Snapshot, Interview Talking Points, and Questions To Investigate.\n"
        "Do not invent factual claims that are not grounded in the prompt.\n\n"
        f"Company: {job.get('company', '')}\n"
        f"Role: {job.get('title', '')}\n"
        f"Location: {job.get('location', '')}\n"
        f"Job details: {(job.get('job_details') or '').strip()}\n"
        f"Requirements: {(job.get('job_requirements') or '').strip()}\n"
        f"Candidate focus: {prompt_context.strip() or 'General interview preparation.'}"
    )
    try:
        generated = ai_helpers._generate_text_with_gemini(prompt)
        if generated.strip() and len(generated.strip()) >= 120:
            return generated.strip()
    except HTTPException:
        pass
    return _build_local_company_research(job, prompt_context)


def _extract_section(text: str, heading: str) -> str:
    lines = text.splitlines()
    start = None
    for index, line in enumerate(lines):
        if line.strip().lower() == heading.lower():
            start = index + 1
            break
    if start is None:
        return ""

    collected = []
    for line in lines[start:]:
        stripped = line.strip()
        if stripped and stripped.endswith(":") and len(stripped.split()) <= 5:
            break
        if stripped in {"Preparation Notes", "Story Bank", "Questions To Ask"}:
            break
        collected.append(line)

    return "\n".join(collected).strip()


def _build_local_interview_prep(job: dict, prompt_context: str) -> dict:
    prep_notes = "\n".join(
        [
            "Preparation Notes",
            "",
            f"- Lead with why this {job.get('title', 'role')} aligns with your strengths.",
            "- Anchor two examples to the core requirements from the job post.",
            "- Prepare one concise risk/mitigation story that shows ownership and follow-through.",
            f"- Candidate focus: {prompt_context.strip() or 'General interview readiness.'}",
        ]
    )
    story_bank = "\n".join(
        [
            "Story Bank",
            "",
            "- STAR Story 1: A project where you delivered under a tight timeline.",
            "- STAR Story 2: A time you resolved ambiguity with clear communication.",
            "- STAR Story 3: A technical challenge and how you measured outcomes.",
        ]
    )
    questions_to_ask = "\n".join(
        [
            "Questions To Ask",
            "",
            "- What does success look like in the first 90 days?",
            "- Which projects are the highest priority for this role this quarter?",
            "- How does the team balance speed, quality, and ownership?",
        ]
    )
    return {
        "interview_prep_notes": prep_notes,
        "interview_story_bank": story_bank,
        "interview_questions_to_ask": questions_to_ask,
    }


def _generate_interview_prep_content(job: dict, prompt_context: str) -> dict:
    prompt = (
        "Create interview preparation content for a candidate.\n"
        "Return plain text only with three exact section headers:\n"
        "Preparation Notes\nStory Bank\nQuestions To Ask\n"
        "Each section should contain concise bullet points.\n"
        "Do not invent factual claims that are not grounded in the prompt.\n\n"
        f"Company: {job.get('company', '')}\n"
        f"Role: {job.get('title', '')}\n"
        f"Location: {job.get('location', '')}\n"
        f"Job details: {(job.get('job_details') or '').strip()}\n"
        f"Requirements: {(job.get('job_requirements') or '').strip()}\n"
        f"Candidate focus: {prompt_context.strip() or 'General interview preparation.'}"
    )

    try:
        generated = ai_helpers._generate_text_with_gemini(prompt).strip()
        if generated:
            prep_notes = _extract_section(generated, "Preparation Notes")
            story_bank = _extract_section(generated, "Story Bank")
            questions = _extract_section(generated, "Questions To Ask")
            if prep_notes and story_bank and questions:
                return {
                    "interview_prep_notes": prep_notes,
                    "interview_story_bank": story_bank,
                    "interview_questions_to_ask": questions,
                }
    except HTTPException:
        pass

    return _build_local_interview_prep(job, prompt_context)


def _fetch_source(url: str, source: str) -> List[JobPosting]:
    with httpx.Client(timeout=20.0, follow_redirects=True) as client:
        response = client.get(url, headers={"Accept": "application/json"})
        response.raise_for_status()
        raw_data = response.json()

        if not isinstance(raw_data, list):
            raise ValueError(f"Unexpected data format from {source}")

        normalized: List[JobPosting] = []
        for index, item in enumerate(raw_data, start=1):
            if not isinstance(item, dict):
                continue
            posting = _normalize_listing(
                item,
                source=source,
                fallback_id=index,
            )
            if posting.title and posting.company:
                normalized.append(posting)

        return normalized


def load_all_postings(force: bool = False) -> List[JobPosting]:
    global postings_cache, postings_cache_loaded_at
    now = datetime.now(timezone.utc)

    if (
        not force
        and postings_cache_loaded_at is not None
        and (now - postings_cache_loaded_at).total_seconds()
        < POSTINGS_CACHE_TTL_SECONDS
        and postings_cache
    ):
        return postings_cache

    combined: List[JobPosting] = []
    errors: List[str] = []

    try:
        internships = _fetch_source(INTERNSHIPS_URL, "internships")
        combined.extend(internships)
    except Exception as exc:
        errors.append(f"internships: {exc}")

    try:
        new_grad = _fetch_source(NEW_GRAD_URL, "new_grad")
        combined.extend(new_grad)
    except Exception as exc:
        errors.append(f"new_grad: {exc}")

    if not combined and postings_cache:
        return postings_cache

    if not combined:
        raise HTTPException(
            status_code=502,
            detail=(
                "Failed to load external postings. " + " | ".join(errors)
            ),
        )

    postings_cache = combined
    postings_cache_loaded_at = now
    return postings_cache


@router.get("/jobs")
def get_jobs(
    q: Optional[str] = Query(None),
    include_archived: bool = Query(False),
    archived_only: bool = Query(False),
    current_user: str = Depends(get_current_user),
):
    result = (
        config.supabase.table("jobs")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    jobs = result.data or []

    if archived_only:
        jobs = [job for job in jobs if _is_archived(job)]
    elif not include_archived:
        jobs = [job for job in jobs if not _is_archived(job)]

    jobs = sorted(
        jobs,
        key=lambda job: (
            job.get("archived_at") or "",
            job.get("activity_date") or "",
            job.get("id") or 0,
        ),
        reverse=True,
    )

    if q and q.strip():
        needle = q.strip().lower()
        jobs = [
            job
            for job in jobs
            if needle in (job.get("title") or "").lower()
            or needle in (job.get("company") or "").lower()
            or needle in (job.get("location") or "").lower()
            or needle in (job.get("stage") or "").lower()
            or needle in (job.get("job_details") or "").lower()
            or needle in (job.get("job_requirements") or "").lower()
            or needle in (job.get("contact_notes") or "").lower()
        ]

    return jobs


@router.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    data = job.model_dump(exclude={"id"})
    data["is_archived"] = False
    data["archived_at"] = ""
    data["user_email"] = current_user
    data["created_at"] = utc_now_iso()
    data["updated_at"] = data["created_at"]
    data = _normalize_response_tracking(data)
    data = _normalize_optional_job_dates(data)

    result = config.supabase.table("jobs").insert(data).execute()
    return {
        "message": "Job created successfully",
        "job": result.data[0],
    }


@router.get("/jobs/{job_id}")
def get_job(job_id: int, current_user: str = Depends(get_current_user)):
    return require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
    )


@router.put("/jobs/{job_id}")
def update_job(
    job_id: int,
    updated: Job,
    current_user: str = Depends(get_current_user),
):
    old_job_data = require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
        columns=(
            "user_email, stage, activity_date, response_status, response_date, "
            "interview_date, follow_up_status, reminder_status, "
            "is_archived, archived_at"
        ),
    )

    # 2. Prepare the new data payload from the frontend request
    data = updated.model_dump(exclude={"id"})
    data["response_status"] = default_response_status_for_stage(
        data.get("stage"),
        data.get("response_status") or None,
    )
    data["response_date"] = data.get("response_date") or ""
    data["user_email"] = current_user
    if data.get("is_archived") is None:
        data["is_archived"] = bool(old_job_data.get("is_archived"))
    if data.get("archived_at") is None:
        data["archived_at"] = old_job_data.get("archived_at") or ""
    data = _apply_stage_transition_defaults(old_job_data, data)
    data["updated_at"] = utc_now_iso()
    data = _normalize_response_tracking(data)
    data = _normalize_optional_job_dates(data)

    # 3. PERSISTENCE 1 (Main Update): Save the new data (including new stage)
    # to the jobs table
    update_result = (
        config.supabase.table("jobs")
        .update(data)
        .eq("id", job_id)
        .execute()
    )

    # 4. DATA INTEGRITY & TIMELINE: Check for transitions and log events

    # Stage change event - This ensures the timeline stays perfectly in sync
    old_stage = old_job_data.get("stage")
    new_stage = data.get("stage")
    if old_stage != new_stage:
        # PERSISTENCE 2: Insert the timestamped record for the Activity Timeline
        config.supabase.table("job_events").insert(
            {
                "job_id": job_id,
                "event_type": "STAGE_CHANGE",
                "old_stage": old_stage,
                "new_stage": new_stage,
            }
        ).execute()

    # Response status event
    old_response_status = old_job_data.get("response_status")
    new_response_status = data.get("response_status")
    if old_response_status != new_response_status:
        config.supabase.table("job_events").insert(
            {
                "job_id": job_id,
                "event_type": "RESPONSE_STATUS",
                "old_stage": old_response_status,
                "new_stage": new_response_status,
            }
        ).execute()

    # Interview date event
    old_interview_date = old_job_data.get("interview_date")
    new_interview_date = data.get("interview_date")
    if old_interview_date != new_interview_date and new_interview_date:
        config.supabase.table("job_events").insert(
            {
                "job_id": job_id,
                "event_type": "INTERVIEW_SCHEDULED",
                "old_stage": old_interview_date,
                "new_stage": new_interview_date,
            }
        ).execute()

    # Follow-up status event
    old_follow_up_status = old_job_data.get("follow_up_status")
    new_follow_up_status = data.get("follow_up_status")
    if old_follow_up_status != new_follow_up_status:
        config.supabase.table("job_events").insert(
            {
                "job_id": job_id,
                "event_type": "FOLLOW_UP_STATUS",
                "old_stage": old_follow_up_status,
                "new_stage": new_follow_up_status,
            }
        ).execute()

    # Reminder status event
    old_reminder_status = old_job_data.get("reminder_status")
    new_reminder_status = data.get("reminder_status")
    if old_reminder_status != new_reminder_status:
        config.supabase.table("job_events").insert(
            {
                "job_id": job_id,
                "event_type": "REMINDER_STATUS",
                "old_stage": old_reminder_status,
                "new_stage": new_reminder_status,
            }
        ).execute()

    return {
        "message": "Job updated successfully",
        "job": update_result.data[0],
    }


def _update_job_archive_status(
    job_id: int,
    current_user: str,
    is_archived: bool,
) -> dict:
    job = require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
        columns="user_email, is_archived",
    )

    payload = {
        "is_archived": is_archived,
        "archived_at": utc_now_iso() if is_archived else "",
        "updated_at": utc_now_iso(),
    }
    update_result = (
        config.supabase.table("jobs")
        .update(payload)
        .eq("id", job_id)
        .execute()
    )

    config.supabase.table("job_events").insert(
        {
            "job_id": job_id,
            "event_type": "ARCHIVED" if is_archived else "RESTORED",
            "old_stage": "active" if is_archived else "archived",
            "new_stage": "archived" if is_archived else "active",
        }
    ).execute()

    return update_result.data[0] if update_result.data else {**job, **payload}


@router.post("/jobs/{job_id}/archive")
def archive_job(job_id: int, current_user: str = Depends(get_current_user)):
    job = _update_job_archive_status(job_id, current_user, True)
    return {"message": "Job archived successfully", "job": job}


@router.post("/jobs/{job_id}/restore")
def restore_job(job_id: int, current_user: str = Depends(get_current_user)):
    job = _update_job_archive_status(job_id, current_user, False)
    return {"message": "Job restored successfully", "job": job}


@router.delete("/jobs/{job_id}")
def delete_job(job_id: int, current_user: str = Depends(get_current_user)):
    require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
        columns="user_email",
    )

    (
        config.supabase.table("job_events")
        .delete()
        .eq("job_id", job_id)
        .execute()
    )
    user_documents = (
        config.supabase.table("documents")
        .select("*")
        .eq("user_email", current_user)
        .execute()
        .data
        or []
    )
    for raw_document in user_documents:
        document = serialize_document(raw_document)
        if job_id not in (document.get("linked_job_ids") or []):
            continue

        linked_job_ids = [
            linked_id
            for linked_id in (document.get("linked_job_ids") or [])
            if linked_id != job_id
        ]
        (
            config.supabase.table("documents")
            .update(
                {
                    "linked_job_ids": linked_job_ids,
                    "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
                    "job_id": linked_job_ids[0] if linked_job_ids else None,
                    "updated_at": utc_now_iso(),
                }
            )
            .eq("id", document["id"])
            .execute()
        )
    config.supabase.table("jobs").delete().eq("id", job_id).execute()
    return {"message": "Job deleted successfully"}


@router.get("/dashboard/metrics", response_model=DashboardMetricsResponse)
def get_dashboard_metrics(current_user: str = Depends(get_current_user)):
    jobs_result = (
        config.supabase.table("jobs")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    jobs = jobs_result.data or []
    job_events = (
        config.supabase.table("job_events")
        .select("*")
        .execute()
        .data
        or []
    )
    return _build_dashboard_metrics(jobs, job_events)


@router.post("/jobs/{job_id}/company-research", response_model=CompanyResearchResponse)
def generate_company_research(
    job_id: int,
    payload: CompanyResearchRequest,
    current_user: str = Depends(get_current_user),
):
    job = require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
    )
    notes = _generate_company_research_notes(job, payload.prompt_context)
    update_payload = {
        "company_research_prompt": payload.prompt_context.strip(),
        "company_research_notes": notes,
        "updated_at": utc_now_iso(),
    }
    result = (
        config.supabase.table("jobs")
        .update(update_payload)
        .eq("id", job_id)
        .execute()
    )
    saved_job = result.data[0] if result.data else {**job, **update_payload}
    return CompanyResearchResponse(
        message="Company research notes generated successfully.",
        notes=notes,
        job=saved_job,
    )


@router.put("/jobs/{job_id}/company-research", response_model=CompanyResearchResponse)
def update_company_research_notes(
    job_id: int,
    payload: CompanyResearchNotesRequest,
    current_user: str = Depends(get_current_user),
):
    job = require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
    )
    update_payload = {
        "company_research_notes": payload.notes,
        "updated_at": utc_now_iso(),
    }
    if payload.prompt_context is not None:
        update_payload["company_research_prompt"] = payload.prompt_context.strip()

    result = (
        config.supabase.table("jobs")
        .update(update_payload)
        .eq("id", job_id)
        .execute()
    )
    saved_job = result.data[0] if result.data else {**job, **update_payload}
    return CompanyResearchResponse(
        message="Company research notes saved successfully.",
        notes=saved_job.get("company_research_notes") or "",
        job=saved_job,
    )


@router.post("/jobs/{job_id}/interview-prep", response_model=InterviewPrepResponse)
def generate_interview_prep(
    job_id: int,
    payload: InterviewPrepRequest,
    current_user: str = Depends(get_current_user),
):
    job = require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
    )
    generated = _generate_interview_prep_content(job, payload.prompt_context)
    update_payload = {
        "interview_prep_notes": generated["interview_prep_notes"],
        "interview_story_bank": generated["interview_story_bank"],
        "interview_questions_to_ask": generated["interview_questions_to_ask"],
        "updated_at": utc_now_iso(),
    }
    result = (
        config.supabase.table("jobs")
        .update(update_payload)
        .eq("id", job_id)
        .execute()
    )
    saved_job = result.data[0] if result.data else {**job, **update_payload}
    return InterviewPrepResponse(
        message="Interview preparation notes generated successfully.",
        interview_prep_notes=saved_job.get("interview_prep_notes") or "",
        interview_story_bank=saved_job.get("interview_story_bank") or "",
        interview_questions_to_ask=saved_job.get("interview_questions_to_ask") or "",
        job=saved_job,
    )


@router.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
        columns="user_email",
    )

    # 2. DATA RETRIEVAL: Pull the complete timeline history for this specific job
    result = (
        config.supabase.table("job_events")
        .select("*")
        .eq("job_id", job_id)
        # Sort descending so the newest changes appear at the top of the UI list
        .order("created_at", desc=True)
        .execute()
    )

    # 3. DELIVERY: Send the sorted array of history logs back to the frontend
    return result.data


@router.get("/postings")
def get_postings(
    q: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    _current_user: str = Depends(get_current_user),
):
    postings = load_all_postings()

    if source and source.strip():
        normalized_source = source.strip().lower()
        if normalized_source != "all":
            postings = [
                posting
                for posting in postings
                if posting.source == normalized_source
            ]

    if q and q.strip():
        needle = q.strip().lower()
        postings = [
            posting
            for posting in postings
            if needle in posting.title.lower()
            or needle in posting.company.lower()
            or needle in posting.location.lower()
            or needle in posting.description.lower()
            or needle in posting.job_type.lower()
            or needle in posting.category.lower()
            or needle in posting.source_label.lower()
        ]

    return postings[:limit]  # SLICED THE RETURN ARRAY


@router.post("/postings/sync")
def sync_postings(_current_user: str = Depends(get_current_user)):
    postings = load_all_postings(force=True)
    return {"message": "Postings synced", "count": len(postings)}


@router.post("/postings/{posting_id}/apply")
def apply_to_posting(
    posting_id: str,
    current_user: str = Depends(get_current_user),
):
    postings = load_all_postings()
    posting = next((p for p in postings if p.id == posting_id), None)
    if not posting:
        raise HTTPException(status_code=404, detail="Job posting not found")

    already_applied = (
        config.supabase.table("jobs")
        .select("id")
        .eq("user_email", current_user)
        .eq("title", posting.title)
        .eq("company", posting.company)
        .execute()
    )
    if already_applied.data:
        return {
            "message": "Already tracked",
            "apply_url": posting.apply_url,
        }

    new_job = {
        "title": posting.title,
        "company": posting.company,
        "location": posting.location,
        "user_email": current_user,
        "stage": "Applied",
        "activity_date": date.today().isoformat(),
        "job_details": posting.description,
        "job_requirements": "",
        "contact_notes": (
            f"[{posting.source_label}] External apply: "
            f"{posting.apply_url}"
        ),
    }
    new_job = _normalize_response_tracking(new_job)

    result = config.supabase.table("jobs").insert(new_job).execute()

    return {
        "message": "Applied successfully",
        "job": result.data[0],
        "apply_url": posting.apply_url,
    }
