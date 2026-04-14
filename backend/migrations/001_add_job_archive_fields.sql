alter table jobs
add column if not exists is_archived boolean not null default false,
add column if not exists archived_at text not null default '';
