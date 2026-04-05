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

# --- Models ---

class Job(BaseModel):
    id: Optional[int] = None
    title: str
    company: str
    location: str
    user_email: Optional[str] = None # Made optional as we inject this from the JWT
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

@app.post("/register")
def register(user: UserCreate):
    # 1. Check if user exists
    result = supabase.table("users").select("email").eq("email", user.email).execute()
    if result.data:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # 2. Hash and Save
    hashed = pwd_context.hash(user.password)
    supabase.table("users").insert({"email": user.email, "hashed_password": hashed}).execute()
    
    # 3. 🔥 NEW: Generate token immediately
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode(
        {"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM
    )
    
    # 4. Return the token so the frontend can log them in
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

# --- Job Endpoints ---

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
    # 1. Fetch to check ownership and old stage
    result = supabase.table("jobs").select("user_email, stage").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
        
    old_job_data = result.data[0]
    if old_job_data["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # 2. Update the data
    data = updated.model_dump(exclude={"id"})
    data["user_email"] = current_user
    update_result = supabase.table("jobs").update(data).eq("id", job_id).execute()

    # 3. Log event if stage changed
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

@app.delete("/jobs/{job_id}")
def delete_job(job_id: int, current_user: str = Depends(get_current_user)):
    # Verify ownership
    result = supabase.table("jobs").select("user_email").eq("id", job_id).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    if result.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")
        
    supabase.table("jobs").delete().eq("id", job_id).execute()
    return {"message": "Job deleted"}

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

# --- Other Endpoints (Postings, Profiles, Passwords) ---

@app.get("/postings")
def get_postings(_current_user: str = Depends(get_current_user)):
    # Returns the hardcoded job_postings list from your original snippet
    return job_postings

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

# ... Include Forgot/Reset/Change Password and Logout endpoints from your snippet ...