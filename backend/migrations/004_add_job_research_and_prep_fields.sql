alter table jobs
add column if not exists company_research_prompt text not null default '',
add column if not exists company_research_notes text not null default '',
add column if not exists interview_prep_notes text not null default '',
add column if not exists interview_story_bank text not null default '',
add column if not exists interview_questions_to_ask text not null default '',
add column if not exists created_at text not null default '',
add column if not exists updated_at text not null default '';
