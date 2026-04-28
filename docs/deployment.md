# Deployment Guide

## Target shape
- Frontend: static host that serves the Vite build output.
- Backend: FastAPI runtime with the `/health` endpoint exposed publicly.
- Database: Supabase Postgres with the SQL migrations in `backend/migrations`.

## Required environment variables
- Frontend: `VITE_API_BASE`
- Backend: `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SECRET_KEY`, `GEMINI_API_KEY`

## Production rollout
1. Add GitHub production secrets (Repository Settings → Secrets and variables → Actions):
   - `PRODUCTION_DATABASE_URL` (Supabase Postgres connection string)
   - `DEPLOY_BACKEND_WEBHOOK`
   - `DEPLOY_FRONTEND_WEBHOOK`
   - `BACKEND_HEALTHCHECK_URL`
   - `FRONTEND_HEALTHCHECK_URL`
2. Set the production environment variables for the frontend and backend.
3. Test migrations locally against production-like data:
   - `DATABASE_URL=... ./backend/scripts/apply_migrations.sh`
4. Merge to `main` and verify `.github/workflows/deploy.yml` completes:
   - `deployment-config-check`
   - `migrate-database`
   - `deploy-backend`
   - `deploy-frontend`
5. Confirm backend `/health` and frontend route checks both return `200`.

## Database migration and rollback plan
- Apply migrations during a low-risk window and capture a database snapshot first.
- Use `backend/scripts/apply_migrations.sh`; it applies ordered migration files and then runs `backend/migrations/verify_production_schema.sql`.
- If rollback is needed, redeploy the previous application build first, then remove or ignore the new columns only after traffic has shifted away from the new code.
- Do not drop `versions` or `linked_job_ids` data until the previous build is confirmed healthy, since those fields now hold user-visible library state.

## Health checks
- Backend health should point to `/health`.
- Frontend health should point to a public route that returns `200`, such as `/login` or the app root.

## Notes
- Deploy workflow now gates backend/frontend deploys on config flags and runs DB migrations first when `PRODUCTION_DATABASE_URL` is configured.
