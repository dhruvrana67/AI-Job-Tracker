from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from typing import List

app = FastAPI()


# =========================
# CORS
# =========================
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================
# MODELS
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
# STORAGE
# =========================
jobs_db: List[Job] = []


# =========================
# ROUTES
# =========================

@app.get("/")
def root():
    return {"message": "Job API running"}


@app.post("/jobs")
def create_job(job: Job):
    jobs_db.append(job)
    return {"message": "Job created successfully", "job": job}


@app.get("/jobs")
def get_jobs():
    return jobs_db


@app.get("/jobs/user/{email}")
def get_jobs_by_user(email: str):
    return [job for job in jobs_db if job.user_email == email]


