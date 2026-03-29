import os
from dotenv import load_dotenv
from fastapi import FastAPI

# Load variables from .env
load_dotenv()
# Define the app and key directly here. 
# Do NOT try to import them from 'main'.
app = FastAPI()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")


@app.get("/")
def read_root():
    return {"status": "Environment Configured", "api_key_loaded": bool(GEMINI_API_KEY)}


@app.get("/status")
def get_status():
    return {"status": "ok"}
