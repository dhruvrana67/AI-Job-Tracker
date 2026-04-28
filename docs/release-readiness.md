# Release Readiness Checklist

## Code and data
- Validate migration runner: `cd backend && DATABASE_URL=... ./scripts/apply_migrations.sh`
- Run backend tests: `cd backend && venv/bin/python -m pytest`
- Run backend lint: `cd backend && venv/bin/python -m flake8 app main.py tests --max-line-length=100`
- Run frontend tests: `cd frontend && npm test -- --run`
- Run frontend build: `cd frontend && npm run build`

## Smoke test script
- Sign in and confirm the dashboard loads stage metrics plus the new velocity/conversion sections.
- Open a job detail page and verify company research generation, interview prep notes, and linked documents all save successfully.
- Open the documents page and confirm upload, rename, duplicate, archive/restore, metadata edits, version upload, and job linking work end to end.
- Download one uploaded file version and one text-based version to verify both export paths.

## Demo hardening
- Keep one job preloaded with linked documents and generated research notes for the walkthrough.
- Keep one archived document available so archive/restore can be shown quickly.
- Verify `VITE_API_BASE` points to the deployed backend before the demo begins.
- Confirm the backend `/health` endpoint and the frontend root route are green immediately before presenting.

## Merge checklist
- PR has a short summary of document library, job detail, analytics, and reliability changes.
- CI passes on the PR branch.
- Production deploy secrets are configured if `main` should auto-deploy:
  - `PRODUCTION_DATABASE_URL`
  - `DEPLOY_BACKEND_WEBHOOK`
  - `DEPLOY_FRONTEND_WEBHOOK`
  - `BACKEND_HEALTHCHECK_URL`
  - `FRONTEND_HEALTHCHECK_URL`
