from datetime import date, datetime, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app import config
from app.auth_utils import get_current_user
from app.schemas import DashboardMetricsResponse, Job, JobPosting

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


def _is_archived(job: dict) -> bool:
    return bool(job.get("is_archived"))


def _build_dashboard_metrics(jobs: List[dict]) -> dict:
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

    return {
        "stage_counts": counts,
        "response_tracking": {
            "active_pipeline": len(active_pipeline),
            "responded": len(responded_jobs),
            "awaiting_response": len(awaiting_response),
            "response_rate": response_rate,
        },
    }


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
    data["response_status"] = default_response_status_for_stage(
        data.get("stage"),
        data.get("response_status") or None,
    )
    data["response_date"] = data.get("response_date") or ""
    data["response_status"] = default_response_status_for_stage(
        data.get("stage"),
        data.get("response_status") or None,
    )
    data["response_date"] = data.get("response_date") or ""
    data["user_email"] = current_user
    data = _normalize_response_tracking(data)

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
    # 1. Fetch the existing job to verify ownership and capture the old data
    result = (
        config.supabase.table("jobs")
        .select(
            "user_email, stage, response_status, interview_date, "
            "follow_up_status, reminder_status, is_archived, archived_at"
        )
        .eq("id", job_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    old_job_data = result.data[0]

    # SECURITY CHECK: Prevent users from modifying jobs they do not own
    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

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
    result = (
        config.supabase.table("jobs")
        .select("user_email, is_archived")
        .eq("id", job_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    job = result.data[0]
    if job["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    payload = {
        "is_archived": is_archived,
        "archived_at": datetime.now(timezone.utc).isoformat() if is_archived else "",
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
    result = (
        config.supabase.table("jobs")
        .select("user_email")
        .eq("id", job_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    job = result.data[0]
    if job["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    (
        config.supabase.table("job_events")
        .delete()
        .eq("job_id", job_id)
        .execute()
    )
    (
        config.supabase.table("documents")
        .delete()
        .eq("user_email", current_user)
        .eq("tracked_job_id", job_id)
        .execute()
    )
    (
        config.supabase.table("documents")
        .delete()
        .eq("user_email", current_user)
        .eq("job_id", job_id)
        .execute()
    )
    config.supabase.table("jobs").delete().eq("id", job_id).execute()
    return {"message": "Job deleted successfully"}


@router.get("/dashboard/metrics", response_model=DashboardMetricsResponse)
def get_dashboard_metrics(current_user: str = Depends(get_current_user)):
    result = (
        config.supabase.table("jobs")
        .select("stage, response_status, response_date, is_archived")
        .eq("user_email", current_user)
        .execute()
    )
    jobs = result.data or []
    return _build_dashboard_metrics(jobs)


@router.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    # 1. SECURITY CHECK: Verify the job exists and belongs to the requesting user
    job_check = (
        config.supabase.table("jobs")
        .select("user_email")
        .eq("id", job_id)
        .execute()
    )
    if not job_check.data or job_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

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
    limit: int = Query(50),  # ADDED LIMIT PARAMETER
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

    result = config.supabase.table("jobs").insert(new_job).execute()

    return {
        "message": "Applied successfully",
        "job": result.data[0],
        "apply_url": posting.apply_url,
    }
