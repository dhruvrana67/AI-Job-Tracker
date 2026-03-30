import os
from dotenv import load_dotenv
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware


load_dotenv()


app = FastAPI()


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


@app.get("/")
def read_root():
    return {
        "status": "Environment Configured",
        "api_key_loaded": bool(GEMINI_API_KEY),
    }


@app.get("/status")
def get_status():
    return {"status": "ok"}


users = []


class User(BaseModel):
    email: str
    password: str


@app.post("/register")
def register(user: User):
    if not user.email or not user.password:
        return {"message": "Email and password required"}

    for u in users:
        if u["email"] == user.email:
            return {"message": "Email already exists"}

    users.append(user.dict())
    return {"message": "User registered successfully"}
    
