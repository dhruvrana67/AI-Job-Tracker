<<<<<<< HEAD
from fastapi import FastAPI
=======
import os
from datetime import datetime, timedelta, timezone
from typing import List, Optional

# Used to fetch external job feeds from GitHub
import httpx

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
>>>>>>> e82fd39 (Add external jobs feed for internships and new grad)
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.auth_routes import router as auth_router
from app.job_routes import router as job_router
from app.profile_routes import router as profile_router

<<<<<<< HEAD
=======
load_dotenv()

# --- Configuration ---

SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)
>>>>>>> e82fd39 (Add external jobs feed for internships and new grad)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(job_router)

<<<<<<< HEAD
# Re-export the shared client so tests and local tooling can still patch `main.supabase`.
supabase = config.supabase
=======

# --- Pydantic Models ---

class Job(BaseModel):
    id: Optional[int] = None
    title: str
    company: str
    location: str
    user_email: Optional[str] = None
    stage: str
    activity_date: str
    deadline: Optional[str] = None
    contact_notes: Optional[str] = None


class JobPosting(BaseModel):
    # We prefix IDs with the source name so internships/new-grad rows do not collide.
    id: str

    # Main info shown on the job card
    title: str
    company: str
    location: str

    # Extra info shown in the browse list
    description: str = ""
    salary_range: str = ""
    job_type: str = ""

    # Real external application link
    apply_url: str = ""

    # Metadata used for labels and filtering
    category: str = ""
    source: str = ""         # internships | new_grad
    source_label: str = ""   # Human-friendly label for UI


class UserCreate(BaseModel):
    email: str
    password: str


class Experience(BaseModel):
    title: str = ""
    company: str = ""
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    description: str = ""
    is_current: bool = False


class Education(BaseModel):
    school: str = ""
    degree: str = ""
    field_of_study: str = ""
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    description: str = ""
    is_current: bool = False


class SkillCreate(BaseModel):
    name: str


class CareerPreferences(BaseModel):
    desired_roles: List[str] = []
    preferred_locations: List[str] = []
    employment_types: List[str] = []
    work_setting: str = ""
    salary_expectation: str = ""
    notes: str = ""


class ProfileUpdate(BaseModel):
    name: str = ""
    bio: str = ""
    location: str = ""
    phone: str = ""
    linkedin: str = ""
    experiences: List[Experience] = []
    educations: List[Education] = []
    skills: List[str] = []
    career_preferences: CareerPreferences = CareerPreferences()


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


class PasswordResetRequest(BaseModel):
    email: str


class PasswordReset(BaseModel):
    token: str
    new_password: str


# --- External Posting Sources / Cache ---

# Internship feed repo
INTERNSHIPS_URL = (
    "https://raw.githubusercontent.com/"
    "SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json"
)

# New-grad feed repo
# If internships work but new-grad does not, this is the first constant to update.
NEW_GRAD_URL = (
    "https://raw.githubusercontent.com/"
    "SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json"
)

# Keep external postings in memory for 30 minutes
POSTINGS_CACHE_TTL_SECONDS = 60 * 30

postings_cache: List[JobPosting] = []
postings_cache_loaded_at: Optional[datetime] = None


# --- Helpers ---

reset_tokens: dict = {}


def _as_text(value) -> str:
    """
    Convert None / list / string into a safe string.
    """
    if value is None:
        return ""

    if isinstance(value, list):
        return ", ".join(str(v).strip() for v in value if str(v).strip())

    return str(value).strip()


def _normalize_listing(item: dict, source: str, fallback_id: int) -> JobPosting:
    """
    Convert one raw external listing into our app's standard JobPosting shape.
    """
    source_label = "Internships" if source == "internships" else "New Grad"

    raw_id = item.get("id")
    # Prefix IDs with source to avoid collisions between repos.
    if raw_id is not None:
        posting_id = f"{source}-{raw_id}"
    else:
        posting_id = f"{source}-{fallback_id}"

    return JobPosting(
        id=posting_id,
        title=_as_text(item.get("title")) or "Untitled Role",
        company=_as_text(item.get("company_name") or item.get("company")) or "Unknown Company",
        location=_as_text(item.get("location") or item.get("locations") or item.get("place")),
        description=_as_text(item.get("description") or item.get("notes")),
        salary_range=_as_text(item.get("salary_range") or item.get("salary") or item.get("compensation")),
        job_type=_as_text(item.get("terms") or item.get("job_type") or item.get("employment_type")),
        apply_url=_as_text(item.get("url") or item.get("application_url") or item.get("apply_url")),
        category=_as_text(item.get("category")),
        source=source,
        source_label=source_label,
    )


def _fetch_source(url: str, source: str) -> List[JobPosting]:
    """
    Fetch one external JSON feed and normalize it.
    """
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

        posting = _normalize_listing(item, source=source, fallback_id=index)

        # Skip obviously broken rows
        if posting.title and posting.company:
            normalized.append(posting)

    return normalized


def load_all_postings(force: bool = False) -> List[JobPosting]:
    """
    Load internships + new-grad feeds and cache them together.

    Behavior:
    - If cache is fresh, use cache.
    - If one source fails but the other works, still return the working source.
    - If both fail and cache exists, fall back to cache.
    - If both fail and no cache exists, raise a backend error.
    """
    global postings_cache, postings_cache_loaded_at

    now = datetime.now(timezone.utc)

    # Use cache if still fresh
    if (
        not force
        and postings_cache_loaded_at is not None
        and (now - postings_cache_loaded_at).total_seconds() < POSTINGS_CACHE_TTL_SECONDS
        and postings_cache
    ):
        return postings_cache

    combined: List[JobPosting] = []
    errors: List[str] = []

    # Try internships source
    try:
        internships = _fetch_source(INTERNSHIPS_URL, "internships")
        combined.extend(internships)
    except Exception as exc:
        errors.append(f"internships: {exc}")

    # Try new-grad source
    try:
        new_grad = _fetch_source(NEW_GRAD_URL, "new_grad")
        combined.extend(new_grad)
    except Exception as exc:
        errors.append(f"new_grad: {exc}")

    # If both sources failed but old cache exists, use old cache
    if not combined and postings_cache:
        return postings_cache

    # If both sources failed and there is no cache, raise an error
    if not combined:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to load external postings. {' | '.join(errors)}"
        )

    # Save the successful combined results in cache
    postings_cache = combined
    postings_cache_loaded_at = now
    return postings_cache


def get_current_user(token: str = Depends(oauth2_scheme)) -> str:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        return email
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


# --- Auth Endpoints ---

@app.get("/")
def root():
    return {"message": "Job API running"}


@app.post("/register")
def register(user: UserCreate):
    result = supabase.table("users").select("email").eq("email", user.email).execute()
    if result.data:
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed = pwd_context.hash(user.password)
    supabase.table("users").insert({"email": user.email, "hashed_password": hashed}).execute()

    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode(
        {"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM
    )

    return {
        "message": "User registered successfully",
        "access_token": token,
        "token_type": "bearer"
    }


@app.post("/login")
def login(user: UserCreate):
    result = supabase.table("users").select("*").eq("email", user.email).execute()
    if not result.data or not pwd_context.verify(user.password, result.data[0]["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode(
        {"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM
    )
    return {"access_token": token, "token_type": "bearer"}


@app.post("/forgot-password")
def forgot_password(body: PasswordResetRequest):
    result = supabase.table("users").select("email").eq("email", body.email).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Email not found")

    expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    token = jwt.encode(
        {"sub": body.email, "exp": expire, "type": "reset"},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    reset_tokens[token] = body.email
    return {"message": "Password reset token generated", "reset_token": token}


@app.post("/reset-password")
def reset_password(body: PasswordReset):
    if body.token not in reset_tokens:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    try:
        payload = jwt.decode(body.token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("type") != "reset":
            raise HTTPException(status_code=400, detail="Invalid token type")
        email = payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    supabase.table("users").update(
        {"hashed_password": pwd_context.hash(body.new_password)}
    ).eq("email", email).execute()
    del reset_tokens[body.token]
    return {"message": "Password reset successfully"}


@app.post("/logout")
def logout(_current_user: str = Depends(get_current_user)):
    return {"message": "Logged out successfully"}


@app.post("/settings/password")
def change_password(body: PasswordChangeRequest, current_user: str = Depends(get_current_user)):
    result = supabase.table("users").select("*").eq("email", current_user).execute()
    stored = result.data[0] if result.data else None

    if not stored or not pwd_context.verify(body.current_password, stored["hashed_password"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    supabase.table("users").update(
        {"hashed_password": pwd_context.hash(body.new_password)}
    ).eq("email", current_user).execute()
    return {"message": "Password updated successfully"}


# --- Profile / Skills Endpoints ---

@app.get("/profile")
def get_profile(current_user: str = Depends(get_current_user)):
    try:
        result = supabase.table("profiles").select("*").eq("user_email", current_user).execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Profile fetch failed: {exc}")

    if not result.data:
        return {}

    row = result.data[0]
    row.pop("user_email", None)
    row["experiences"] = row.get("experiences") or []
    row["educations"] = row.get("educations") or []
    row["skills"] = row.get("skills") or []
    row["career_preferences"] = row.get("career_preferences") or CareerPreferences().model_dump()
    return row


@app.get("/skills")
def get_skills(_current_user: str = Depends(get_current_user)):
    try:
        result = supabase.table("skills").select("*").execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Skills fetch failed: {exc}")

    names = sorted(
        [row.get("name", "") for row in (result.data or []) if row.get("name")],
        key=str.lower,
    )
    return names


@app.post("/skills")
def create_skill(skill: SkillCreate, _current_user: str = Depends(get_current_user)):
    name = skill.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Skill name is required")

    try:
        existing = supabase.table("skills").select("*").eq("name", name).execute()
        if existing.data:
            return {"name": existing.data[0]["name"], "message": "Skill already exists"}

        result = supabase.table("skills").insert({"name": name}).execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Skill creation failed: {exc}")

    return {"name": result.data[0]["name"], "message": "Skill created successfully"}


@app.post("/profile")
def update_profile(profile: ProfileUpdate, current_user: str = Depends(get_current_user)):
    data = profile.model_dump()
    data["user_email"] = current_user

    try:
        supabase.table("profiles").upsert(data, on_conflict="user_email").execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Profile update failed: {exc}")

    return {"message": "Profile updated successfully"}


# --- Saved Jobs Endpoints ---

@app.get("/jobs")
def get_jobs(
    q: Optional[str] = Query(None),
    current_user: str = Depends(get_current_user),
):
    """
    Return only the current user's saved jobs.
    Optional q parameter supports dashboard search.
    """
    result = supabase.table("jobs").select("*").eq("user_email", current_user).execute()
    jobs = result.data or []

    if q and q.strip():
        needle = q.strip().lower()
        jobs = [
            job for job in jobs
            if needle in (job.get("title") or "").lower()
            or needle in (job.get("company") or "").lower()
            or needle in (job.get("location") or "").lower()
            or needle in (job.get("stage") or "").lower()
            or needle in (job.get("contact_notes") or "").lower()
        ]

    return jobs


@app.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    data = job.model_dump(exclude={"id"})
    data["user_email"] = current_user
    result = supabase.table("jobs").insert(data).execute()
    return {"message": "Job created successfully", "job": result.data[0]}


@app.get("/jobs/{job_id}")
def get_job(job_id: int, current_user: str = Depends(get_current_user)):
    result = supabase.table("jobs").select("*").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    job = result.data[0]
    if job["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    return job


@app.put("/jobs/{job_id}")
def update_job(job_id: int, updated: Job, current_user: str = Depends(get_current_user)):
    result = supabase.table("jobs").select("user_email, stage").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")

    old_job_data = result.data[0]
    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    data = updated.model_dump(exclude={"id"})
    data["user_email"] = current_user
    update_result = supabase.table("jobs").update(data).eq("id", job_id).execute()

    old_stage = old_job_data.get("stage")
    new_stage = data.get("stage")

    if old_stage != new_stage:
        event_data = {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": old_stage,
            "new_stage": new_stage
        }
        supabase.table("job_events").insert(event_data).execute()

    return {"message": "Job updated successfully", "job": update_result.data[0]}


@app.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    job_check = supabase.table("jobs").select("user_email").eq("id", job_id).execute()
    if not job_check.data or job_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    result = (
        supabase.table("job_events")
        .select("*")
        .eq("job_id", job_id)
        .order("created_at", desc=True)
        .execute()
    )
    return result.data


# --- External Browse Jobs Endpoints ---

@app.get("/postings")
def get_postings(
    q: Optional[str] = Query(None),
    source: Optional[str] = Query(None),  # all | internships | new_grad
    _current_user: str = Depends(get_current_user),
):
    """
    Return the combined external job feed.
    Supports:
    - q: text search
    - source: internships | new_grad | all
    """
    postings = load_all_postings()

    # Filter by source
    if source and source.strip():
        normalized_source = source.strip().lower()
        if normalized_source != "all":
            postings = [p for p in postings if p.source == normalized_source]

    # Filter by text query
    if q and q.strip():
        needle = q.strip().lower()
        postings = [
            posting for posting in postings
            if needle in posting.title.lower()
            or needle in posting.company.lower()
            or needle in posting.location.lower()
            or needle in posting.description.lower()
            or needle in posting.job_type.lower()
            or needle in posting.category.lower()
            or needle in posting.source_label.lower()
        ]

    return postings


@app.post("/postings/sync")
def sync_postings(_current_user: str = Depends(get_current_user)):
    """
    Force-refresh the external postings cache.
    Useful while testing.
    """
    postings = load_all_postings(force=True)
    return {"message": "Postings synced", "count": len(postings)}


@app.post("/postings/{posting_id}/apply")
def apply_to_posting(posting_id: str, current_user: str = Depends(get_current_user)):
    from datetime import date

    postings = load_all_postings()
    posting = next((p for p in postings if p.id == posting_id), None)

    if not posting:
        raise HTTPException(status_code=404, detail="Job posting not found")

    already_applied = (
        supabase.table("jobs")
        .select("id")
        .eq("user_email", current_user)
        .eq("title", posting.title)
        .eq("company", posting.company)
        .execute()
    )

    # Do not duplicate the same role in the user's tracker
    if already_applied.data:
        return {
            "message": "Already tracked",
            "apply_url": posting.apply_url,
        }

    # Save the posting into the user's own tracker
    new_job = {
        "title": posting.title,
        "company": posting.company,
        "location": posting.location,
        "user_email": current_user,
        "stage": "Applied",
        "activity_date": date.today().isoformat(),
        "contact_notes": f"[{posting.source_label}] External apply: {posting.apply_url}",
    }

    result = supabase.table("jobs").insert(new_job).execute()

    return {
        "message": "Applied successfully",
        "job": result.data[0],
        "apply_url": posting.apply_url,
    }
>>>>>>> e82fd39 (Add external jobs feed for internships and new grad)
