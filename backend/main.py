import os
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel
from supabase import create_client, Client


load_dotenv()

# --- Configuration ---
SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")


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
    id: int
    title: str
    company: str
    location: str
    description: str
    salary_range: str
    job_type: str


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


# --- Mock Data ---

job_postings: List[JobPosting] = [
    JobPosting(
        id=1, title="Software Engineer", company="One Piece Tech",
        location="Remote", salary_range="$120k - $150k",
        job_type="Full-time",
        description="Build the next generation of pirate tracking software."
    ),
    JobPosting(
        id=2, title="Frontend Developer", company="Gringotts",
        location="London, UK", salary_range="£80k - £100k",
        job_type="Contract",
        description="Secure UI development for wizarding bank portals."
    ),
    JobPosting(
        id=3, title="Data Scientist", company="Capsule Corp",
        location="West City", salary_range="$140k - $180k",
        job_type="Full-time",
        description="Analyze dragon radar signals and energy fluctuations."
    ),
    JobPosting(
        id=4, title="UI/UX Designer", company="Hooli",
        location="Palo Alto, CA", salary_range="$110k - $140k",
        job_type="Full-time",
        description="Designing the 'Box' interface for enterprise storage."
    ),
    JobPosting(
        id=5, title="Backend Engineer", company="Pied Piper",
        location="Remote", salary_range="$130k - $165k",
        job_type="Full-time",
        description="Optimizing middle-out compression algorithms."
    ),
]


# --- Helpers ---

reset_tokens: dict = {}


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
        [row.get("name", "") for row in result.data if row.get("name")],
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


@app.get("/jobs")
def get_jobs(current_user: str = Depends(get_current_user)):
    result = supabase.table("jobs").select("*").eq("user_email", current_user).execute()
    return result.data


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

    result = supabase.table("job_events") \
        .select("*") \
        .eq("job_id", job_id) \
        .order("created_at", desc=True) \
        .execute()
    return result.data


@app.get("/postings")
def get_postings(_current_user: str = Depends(get_current_user)):
    return job_postings


@app.post("/postings/{posting_id}/apply")
def apply_to_posting(posting_id: int, current_user: str = Depends(get_current_user)):
    from datetime import date
    posting = next((p for p in job_postings if p.id == posting_id), None)
    if not posting:
        raise HTTPException(status_code=404, detail="Job posting not found")

    already_applied = supabase.table("jobs").select("id").eq("user_email", current_user).eq(
        "title", posting.title
    ).eq("company", posting.company).execute()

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
    result = supabase.table("jobs").insert(new_job).execute()
    return {"message": "Applied successfully", "job": result.data[0]}
