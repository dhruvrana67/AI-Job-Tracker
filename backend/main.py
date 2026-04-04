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


class Job(BaseModel):
    id: Optional[int] = None
    title: str
    company: str
    location: str
    user_email: str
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


class ProfileUpdate(BaseModel):
    name: str = ""
    bio: str = ""
    location: str = ""
    phone: str = ""
    linkedin: str = ""


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


class PasswordResetRequest(BaseModel):
    email: str


class PasswordReset(BaseModel):
    token: str
    new_password: str


# In-memory store for short-lived reset tokens (15-minute expiry, no need to persist)
reset_tokens: dict = {}

job_postings: List[JobPosting] = [
    JobPosting(
        id=1, title="Software Engineer", company="Google",
        location="New York, NY", salary_range="$120k - $160k",
        job_type="Full-time",
        description="Build and scale backend systems for Google Search."
    ),
    JobPosting(
        id=2, title="Frontend Developer", company="Meta",
        location="San Francisco, CA", salary_range="$110k - $150k",
        job_type="Full-time",
        description="Build React-based UIs for Facebook and Instagram products."
    ),
    JobPosting(
        id=3, title="Data Engineer", company="Amazon",
        location="Seattle, WA", salary_range="$115k - $145k",
        job_type="Full-time",
        description="Design and maintain data pipelines for AWS analytics."
    ),
    JobPosting(
        id=4, title="Backend Engineer", company="Stripe",
        location="Remote", salary_range="$130k - $170k",
        job_type="Full-time",
        description="Develop payment infrastructure used by millions of businesses."
    ),
    JobPosting(
        id=5, title="ML Engineer", company="OpenAI",
        location="San Francisco, CA", salary_range="$150k - $200k",
        job_type="Full-time",
        description="Train and deploy large-scale machine learning models."
    ),
    JobPosting(
        id=6, title="DevOps Engineer", company="Netflix",
        location="Los Gatos, CA", salary_range="$125k - $165k",
        job_type="Full-time",
        description="Maintain CI/CD pipelines and cloud infrastructure at scale."
    ),
    JobPosting(
        id=7, title="iOS Developer", company="Apple",
        location="Cupertino, CA", salary_range="$120k - $155k",
        job_type="Full-time",
        description="Build features for iOS apps used by over a billion users."
    ),
    JobPosting(
        id=8, title="Security Engineer", company="Cloudflare",
        location="Remote", salary_range="$115k - $150k",
        job_type="Full-time",
        description="Protect global network infrastructure from threats."
    ),
]


def get_current_user(token: str = Depends(oauth2_scheme)) -> str:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        return email
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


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
    return {"message": "User registered successfully"}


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
def change_password(
    body: PasswordChangeRequest,
    current_user: str = Depends(get_current_user)
):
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
    result = supabase.table("profiles").select("*").eq("user_email", current_user).execute()
    if not result.data:
        return {}
    row = result.data[0]
    row.pop("user_email", None)
    return row


@app.post("/profile")
def update_profile(profile: ProfileUpdate, current_user: str = Depends(get_current_user)):
    data = profile.model_dump()
    data["user_email"] = current_user
    supabase.table("profiles").upsert(data, on_conflict="user_email").execute()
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

@app.get("/jobs/{job_id}/events")
def get_job_events(job_id: int, current_user: str = Depends(get_current_user)):
    # 1. Verify the user actually owns this job before showing history
    job_check = supabase.table("jobs").select("user_email").eq("id", job_id).execute()
    if not job_check.data:
        raise HTTPException(status_code=404, detail="Job not found")
    if job_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # 2. Fetch all events for this job, newest first
    result = supabase.table("job_events") \
        .select("*") \
        .eq("job_id", job_id) \
        .order("created_at", desc=True) \
        .execute()
        
    return result.data


@app.put("/jobs/{job_id}")
def update_job(job_id: int, updated: Job, current_user: str = Depends(get_current_user)):
    # 1. Fetch the existing job to check ownership AND see the old stage
    result = supabase.table("jobs").select("user_email, stage").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
        
    old_job_data = result.data[0]
    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # 2. Prep the new data
    updated_model_dump = updated.model_dump(exclude={"id"})
    data = updated_model_dump
    data["user_email"] = current_user
    
    # 3. Update the job details
    update_result = supabase.table("jobs").update(data).eq("id", job_id).execute()

    # 4. S2-009 Logic: If the stage changed, log it in job_events!
    old_stage = old_job_data.get("stage")
    new_stage = updated_model_dump.get("stage")
    
    if old_stage != new_stage:
        event_data = {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": old_stage,
            "new_stage": new_stage
        }
        # Insert the event into our new table
        supabase.table("job_events").insert(event_data).execute()

    return {"message": "Job updated successfully", "job": update_result.data[0]}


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
