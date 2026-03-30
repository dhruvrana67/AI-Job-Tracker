from fastapi import FastAPI
from pydantic import BaseModel
import os
from datetime import datetime, timedelta, timezone
from typing import List

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 hours

print("🚀 THIS IS THE REAL BACKEND FILE")

app = FastAPI()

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
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")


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
class UserCreate(BaseModel):
    email: str
    password: str


class UserInDB(BaseModel):
    email: str
    hashed_password: str


jobs: List[Job] = []
users_db: dict = {}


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
    api_key = os.getenv("GEMINI_API_KEY")
    return {
        "message": "API running",
        "api_key_loaded": bool(api_key and api_key != "insert_your_key_here"),
    }


# ✅ GET ALL JOBS
@app.post("/register")
def register(user: UserCreate):
    if user.email in users_db:
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed = pwd_context.hash(user.password)
    users_db[user.email] = UserInDB(email=user.email, hashed_password=hashed)
    return {"message": "User registered successfully"}


@app.post("/login")
def login(user: UserCreate):
    stored = users_db.get(user.email)
    if not stored or not pwd_context.verify(user.password, stored.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    token = jwt.encode(
        {"sub": user.email, "exp": expire}, SECRET_KEY, algorithm=ALGORITHM
    )
    return {"access_token": token, "token_type": "bearer"}


@app.get("/jobs")
def get_jobs(current_user: str = Depends(get_current_user)):
    return [job for job in jobs if job.user_email == current_user]


# ✅ GET JOBS BY USER
@app.get("/jobs/user/{email}")
def get_jobs_by_user(email: str):
    return [job.dict() for job in jobs_db if job.user_email == email]
@app.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    job_with_user = job.model_copy(update={"user_email": current_user})
    jobs.append(job_with_user)
    return {"message": "Job created successfully", "job": job_with_user}
