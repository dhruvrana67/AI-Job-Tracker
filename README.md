# CS490-Project-One-Piece

## Local setup
1. Clone the repository.
2. Create a repo-root `.env` file from `.env.example` if your team uses one.
3. Add backend secrets:
   - `SUPABASE_URL`
   - `SUPABASE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` for backend Supabase Storage uploads
   - `SECRET_KEY`
   - `GEMINI_API_KEY`
4. Install backend dependencies:
   - `cd backend`
   - create and activate your virtual environment
   - `pip install -r requirements.txt`
5. Install frontend dependencies:
   - `cd frontend`
   - `npm install`

## Run locally
- Backend: `cd backend && venv/bin/uvicorn main:app --reload`
- Frontend: `cd frontend && npm run dev`

## Supabase note
- Backend document uploads use Supabase Storage through the server.
- Use `SUPABASE_SERVICE_ROLE_KEY` in the backend environment for storage writes and signed URLs.
- A publishable/anon key alone can still hit row-level security errors like `403 Unauthorized` during uploads.

## Test locally
- Backend tests: `cd backend && venv/bin/python -m pytest`
- Backend lint: `cd backend && venv/bin/python -m flake8 app main.py tests --max-line-length=100`
- Frontend tests: `cd frontend && npm test -- --run`
- Frontend build: `cd frontend && npm run build`

## Migrations
- Apply SQL files in `backend/migrations` in numeric order.
- New Sprint 3 work adds document-library fields plus job research and prep fields in:
  - `backend/migrations/003_add_document_library_fields.sql`
  - `backend/migrations/004_add_job_research_and_prep_fields.sql`

## Deployment and release docs
- Deployment guide: `docs/deployment.md`
- Release readiness checklist: `docs/release-readiness.md`
- Production workflow scaffold: `.github/workflows/deploy.yml`
