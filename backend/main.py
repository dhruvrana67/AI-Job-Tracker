from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from typing import List

print("🚀 THIS IS THE REAL BACKEND FILE")

app = FastAPI()

# =========================
# 🌐 CORS (frontend access)
# =========================
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================
# 📦 MODELS
# =========================
class Job(BaseModel):
    id: int
    title: str
    company: str
    location: str
    user_email: str
    stage: str
    activity_date: str


# =========================
# 🧠 IN-MEMORY STORAGE
# =========================
jobs_db: List[Job] = []


# =========================
# 🚀 ROUTES
# =========================
@app.get("/")
def root():
    return {"message": "Job API running"}


# ✅ CREATE JOB
@app.post("/jobs")
def create_job(job: Job):
    jobs_db.append(job)
    return {
        "message": "Job created successfully",
        "job": job.dict()   # ensures all fields return cleanly
    }


# ✅ GET ALL JOBS
@app.get("/jobs")
def get_jobs():
    return [job.dict() for job in jobs_db]


# ✅ GET JOBS BY USER
@app.get("/jobs/user/{email}")
def get_jobs_by_user(email: str):
    return [job.dict() for job in jobs_db if job.user_email == email]
