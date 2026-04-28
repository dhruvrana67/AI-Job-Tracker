#!/usr/bin/env bash

set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required."
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_DIR="$ROOT_DIR/backend/migrations"

echo "Applying SQL migrations from $MIGRATIONS_DIR ..."

for migration in "$MIGRATIONS_DIR"/[0-9][0-9][0-9]_*.sql; do
  echo "-> $(basename "$migration")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
done

echo "Running schema verification ..."
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/verify_production_schema.sql"

echo "Migrations and schema verification completed successfully."

