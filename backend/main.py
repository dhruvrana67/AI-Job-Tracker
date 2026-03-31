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
    id: int
    title: str
    company: str
    location: str
    user_email: str
    stage: str
    activity_date: str


class UserCreate(BaseModel):
    email: str
    password: str


class UserInDB(BaseModel):
    email: str
    hashed_password: str


jobs: List[Job] = []
users_db: dict = {}
reset_tokens: dict = {}
profiles_db: dict = {}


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


@app.post("/forgot-password")
def forgot_password(body: PasswordResetRequest):
    if body.email not in users_db:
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
    users_db[email] = UserInDB(
        email=email, hashed_password=pwd_context.hash(body.new_password)
    )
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
    stored = users_db.get(current_user)
    if not stored or not pwd_context.verify(body.current_password, stored.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    users_db[current_user] = UserInDB(
        email=current_user,
        hashed_password=pwd_context.hash(body.new_password)
    )
    return {"message": "Password updated successfully"}


@app.get("/profile")
def get_profile(current_user: str = Depends(get_current_user)):
    return profiles_db.get(current_user, {})


@app.post("/profile")
def update_profile(profile: ProfileUpdate, current_user: str = Depends(get_current_user)):
    profiles_db[current_user] = profile.model_dump()
    return {"message": "Profile updated successfully"}


@app.get("/jobs")
def get_jobs(current_user: str = Depends(get_current_user)):
    return [job for job in jobs if job.user_email == current_user]


@app.post("/jobs")
def create_job(job: Job, current_user: str = Depends(get_current_user)):
    job_with_user = job.model_copy(update={"user_email": current_user})
    jobs.append(job_with_user)
    return {"message": "Job created successfully", "job": job_with_user}


@app.put("/jobs/{job_id}")
def update_job(job_id: int, updated: Job, current_user: str = Depends(get_current_user)):
    for i, job in enumerate(jobs):
        if job.id == job_id and job.user_email == current_user:
            jobs[i] = updated.model_copy(update={"user_email": current_user})
            return {"message": "Job updated successfully", "job": jobs[i]}
    raise HTTPException(status_code=404, detail="Job not found")
