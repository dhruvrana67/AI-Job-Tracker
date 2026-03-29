import os
from dotenv import load_dotenv
from fastapi import FastAPI

# Load variables from .env
load_dotenv()

app = FastAPI()

# Now you can access your key safely like this:
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


@app.get("/")
def read_root():
    return {"status": "Environment Configured", "api_key_loaded": bool(GEMINI_API_KEY)}


@app.get("/status")
def get_status():
    return {"status": "online", "version": "1.0.0"}
    