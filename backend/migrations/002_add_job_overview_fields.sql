alter table jobs
add column if not exists job_details text not null default '',
add column if not exists job_requirements text not null default '';
