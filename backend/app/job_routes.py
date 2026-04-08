from datetime import date

from fastapi import APIRouter, Depends, HTTPException

from app import config
from app.auth_utils import get_current_user
from app.mock_data import job_postings
from app.schemas import Job


router = APIRouter()


@router.get("/jobs")
def get_jobs(current_user: str = Depends(get_current_user)):
    result = config.supabase.table("jobs").select("*").eq("user_email", current_user).execute()
    return result.data


@router.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    data = job.model_dump(exclude={"id"})
    data["user_email"] = current_user
    result = config.supabase.table("jobs").insert(data).execute()
    return {"message": "Job created successfully", "job": result.data[0]}


@router.get("/jobs/{job_id}")
def get_job(job_id: int, current_user: str = Depends(get_current_user)):
    result = config.supabase.table("jobs").select("*").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    job = result.data[0]
    if job["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")
    return job


@router.put("/jobs/{job_id}")
def update_job(job_id: int, updated: Job, current_user: str = Depends(get_current_user)):
    result = config.supabase.table("jobs").select("user_email, stage").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    old_job_data = result.data[0]
    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    data = updated.model_dump(exclude={"id"})
    data["user_email"] = current_user
    update_result = config.supabase.table("jobs").update(data).eq("id", job_id).execute()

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

    return {"message": "Job updated successfully", "job": update_result.data[0]}


@router.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    job_check = config.supabase.table("jobs").select("user_email").eq("id", job_id).execute()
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
def get_postings(_current_user: str = Depends(get_current_user)):
    return job_postings


@router.post("/postings/{posting_id}/apply")
def apply_to_posting(posting_id: int, current_user: str = Depends(get_current_user)):
    posting = next((p for p in job_postings if p.id == posting_id), None)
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
        raise HTTPException(status_code=400, detail="Already applied to this job")

    new_job = {
        "title": posting.title,
        "company": posting.company,
        "location": posting.location,
        "user_email": current_user,
        "stage": "Applied",
        "activity_date": date.today().isoformat(),
    }
    result = config.supabase.table("jobs").insert(new_job).execute()
    return {"message": "Applied successfully", "job": result.data[0]}
