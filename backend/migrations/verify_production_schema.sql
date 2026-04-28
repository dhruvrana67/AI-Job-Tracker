-- Verifies that required production columns exist after migrations.
-- Run with:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/verify_production_schema.sql

do $$
declare
  missing_columns text[] := array[]::text[];
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'is_archived'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.is_archived');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'archived_at'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.archived_at');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'job_details'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.job_details');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'job_requirements'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.job_requirements');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'company_research_notes'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.company_research_notes');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'interview_prep_notes'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.interview_prep_notes');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'created_at'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.created_at');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'jobs' and column_name = 'updated_at'
  ) then
    missing_columns := array_append(missing_columns, 'jobs.updated_at');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'documents' and column_name = 'versions'
  ) then
    missing_columns := array_append(missing_columns, 'documents.versions');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'documents' and column_name = 'current_version_id'
  ) then
    missing_columns := array_append(missing_columns, 'documents.current_version_id');
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_name = 'documents' and column_name = 'linked_job_ids'
  ) then
    missing_columns := array_append(missing_columns, 'documents.linked_job_ids');
  end if;

  if array_length(missing_columns, 1) is not null then
    raise exception 'Missing required production columns: %', array_to_string(missing_columns, ', ');
  end if;
end $$;

