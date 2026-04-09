from datetime import date, datetime, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app import config
from app.auth_utils import get_current_user
from app.schemas import Job, JobPosting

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


def _as_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        return ", ".join(str(v).strip() for v in value if str(v).strip())
    return str(value).strip()


def _normalize_listing(item: dict, source: str, fallback_id: int) -> JobPosting:
    source_label = "Internships" if source == "internships" else "New Grad"

    raw_id = item.get("id")
    posting_id = (
        f"{source}-{raw_id}"
        if raw_id is not None
        else f"{source}-{fallback_id}"
    )

    company = _as_text(item.get("company_name") or item.get("company"))
    location = _as_text(
        item.get("location") or item.get("locations") or item.get("place")
    )
    description = _as_text(item.get("description") or item.get("notes"))
    salary_range = _as_text(
        item.get("salary_range")
        or item.get("salary")
        or item.get("compensation")
    )
    job_type = _as_text(
        item.get("terms")
        or item.get("job_type")
        or item.get("employment_type")
    )
    apply_url = _as_text(
        item.get("url")
        or item.get("application_url")
        or item.get("apply_url")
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
        and (
            now - postings_cache_loaded_at
        ).total_seconds() < POSTINGS_CACHE_TTL_SECONDS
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
                "Failed to load external postings. "
                + " | ".join(errors)
            ),
        )

    postings_cache = combined
    postings_cache_loaded_at = now
    return postings_cache


@router.get("/jobs")
def get_jobs(
    q: Optional[str] = Query(None),
    current_user: str = Depends(get_current_user),
):
    result = (
        config.supabase.table("jobs")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    jobs = result.data or []

    if q and q.strip():
        needle = q.strip().lower()
        jobs = [
            job
            for job in jobs
            if needle in (job.get("title") or "").lower()
            or needle in (job.get("company") or "").lower()
            or needle in (job.get("location") or "").lower()
            or needle in (job.get("stage") or "").lower()
            or needle in (job.get("contact_notes") or "").lower()
        ]

    return jobs


@router.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    data = job.model_dump(exclude={"id"})
    data["user_email"] = current_user

    result = config.supabase.table("jobs").insert(data).execute()

    return {
        "message": "Job created successfully",
        "job": result.data[0],
    }


@router.get("/jobs/{job_id}")
def get_job(job_id: int, current_user: str = Depends(get_current_user)):
    result = (
        config.supabase.table("jobs")
        .select("*")
        .eq("id", job_id)
        .execute()
    )

    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    job = result.data[0]

    if job["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    return job


@router.put("/jobs/{job_id}")
def update_job(
    job_id: int,
    updated: Job,
    current_user: str = Depends(get_current_user),
):
    result = (
        config.supabase.table("jobs")
        .select("user_email, stage")
        .eq("id", job_id)
        .execute()
    )

    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    old_job_data = result.data[0]

    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    data = updated.model_dump(exclude={"id"})
    data["user_email"] = current_user

    update_result = (
        config.supabase.table("jobs")
        .update(data)
        .eq("id", job_id)
        .execute()
    )

    old_stage = old_job_data.get("stage")
    new_stage = data.get("stage")

    if old_stage != new_stage:
        event_data = {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": old_stage,
            "new_stage": new_stage,
        }
        config.supabase.table("job_events").insert(event_data).execute()

    return {
        "message": "Job updated successfully",
        "job": update_result.data[0],
    }


@router.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    job_check = (
        config.supabase.table("jobs")
        .select("user_email")
        .eq("id", job_id)
        .execute()
    )

    if not job_check.data or job_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    result = (
        config.supabase.table("job_events")
        .select("*")
        .eq("job_id", job_id)
        .order("created_at", desc=True)
        .execute()
    )

    return result.data


@router.get("/postings")
def get_postings(
    q: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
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

    return postings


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
        "contact_notes": (
            f"[{posting.source_label}] External apply: "
            f"{posting.apply_url}"
        ),
    }

    result = config.supabase.table("jobs").insert(new_job).execute()

    return {
        "message": "Applied successfully",
        "job": result.data[0],
        "apply_url": posting.apply_url,
    }
