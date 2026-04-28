# Deployment Guide

## Target shape
- Frontend: static host that serves the Vite build output.
- Backend: FastAPI runtime with the `/health` endpoint exposed publicly.
- Database: Supabase Postgres with the SQL migrations in `backend/migrations`.

## Required environment variables
- Frontend: `VITE_API_BASE`
- Backend: `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SECRET_KEY`, `GEMINI_API_KEY`

## Production rollout
1. Apply the SQL files in `backend/migrations` in order.
2. Set the production environment variables for the frontend and backend.
3. Configure the GitHub Actions secrets used by `.github/workflows/deploy.yml`:
   - `DEPLOY_BACKEND_WEBHOOK`
   - `DEPLOY_FRONTEND_WEBHOOK`
   - `BACKEND_HEALTHCHECK_URL`
   - `FRONTEND_HEALTHCHECK_URL`
4. Merge to `main` and verify that the deploy workflow completes.
5. Confirm the backend `/health` check and the frontend landing page both return successfully.

## Database migration and rollback plan
- Apply migrations during a low-risk window and capture a database snapshot first.
- Run `001` through `004` in order so archive, overview, document-library, and research fields are all present before the new code goes live.
- If rollback is needed, redeploy the previous application build first, then remove or ignore the new columns only after traffic has shifted away from the new code.
- Do not drop `versions` or `linked_job_ids` data until the previous build is confirmed healthy, since those fields now hold user-visible library state.

## Health checks
- Backend health should point to `/health`.
- Frontend health should point to a public route that returns `200`, such as `/login` or the app root.

## Notes
- The deploy workflow is ready for repo-side automation, but it still needs real production webhooks and health-check URLs before it can ship traffic.
