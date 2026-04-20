from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.ai_routes import router as ai_router
from app.auth_routes import router as auth_router
from app.job_routes import router as job_router
from app.profile_routes import router as profile_router
from app.document_routes import router as document_router
from app.observability import install_observability

app = FastAPI(
    title="JobTracker API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

install_observability(app)

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(job_router)
app.include_router(ai_router)
app.include_router(document_router)


@app.get("/health")
def health_check():
    return {"status": "ok"}


# Re-export the shared client so tests and local tooling can still patch `main.supabase`.
supabase = config.supabase
