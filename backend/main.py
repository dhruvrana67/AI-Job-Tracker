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
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 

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
    user_email: Optional[str] = None
    stage: str
    activity_date: str
    salary: Optional[str] = None  # New salary field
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
    )
]

# --- Auth Helpers ---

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
    result = supabase.table("users").select("email").eq("email", user.email).execute()
    if result.data:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed = pwd_context.hash(user.password)
    supabase.table("users").insert({"email": user.email, "hashed_password": hashed}).execute()
    
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode({"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)
    
    return {"message": "User registered successfully", "access_token": token, "token_type": "bearer"}

@app.post("/login")
def login(user: UserCreate):
    result = supabase.table("users").select("*").eq("email", user.email).execute()
    if not result.data or not pwd_context.verify(user.password, result.data[0]["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode({"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM)
    return {"access_token": token, "token_type": "bearer"}

# --- Job Endpoints ---

@app.get("/jobs")
def get_jobs(current_user: str = Depends(get_current_user)):
    return supabase.table("jobs").select("*").eq("user_email", current_user).execute().data

@app.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    data = job.model_dump(exclude={"id"})
    data["user_email"] = current_user
    result = supabase.table("jobs").insert(data).execute()
    return {"message": "Job created successfully", "job": result.data[0]}

@app.put("/jobs/{job_id}")
def update_job(job_id: int, updated: Job, current_user: str = Depends(get_current_user)):
    result = supabase.table("jobs").select("user_email, stage").eq("id", job_id).execute()
    if not result.data or result.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    old_stage = result.data[0].get("stage")
    data = updated.model_dump(exclude={"id"})
    data["user_email"] = current_user
    update_result = supabase.table("jobs").update(data).eq("id", job_id).execute()

    if old_stage != data.get("stage"):
        supabase.table("job_events").insert({
            "job_id": job_id, "event_type": "STAGE_CHANGE",
            "old_stage": old_stage, "new_stage": data.get("stage")
        }).execute()

    return {"message": "Job updated successfully", "job": update_result.data[0]}

@app.post("/postings/{posting_id}/apply")
def apply_to_posting(posting_id: int, current_user: str = Depends(get_current_user)):
    posting = next((p for p in job_postings if p.id == posting_id), None)
    if not posting: raise HTTPException(status_code=404, detail="Not found")
    
    new_job = {
        "title": posting.title, "company": posting.company, "location": posting.location,
        "user_email": current_user, "stage": "Applied", "salary": posting.salary_range,
        "activity_date": datetime.now(timezone.utc).date().isoformat()
    }
    result = supabase.table("jobs").insert(new_job).execute()
    return {"message": "Applied successfully", "job": result.data[0]}

@app.get("/postings")
def get_postings(): return job_postings