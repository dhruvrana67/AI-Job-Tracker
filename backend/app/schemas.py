from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class Job(BaseModel):
    id: Optional[int] = None
    title: str
    company: str
    location: str
    user_email: Optional[str] = None
    stage: str
    activity_date: str
    deadline: Optional[str] = None
    job_details: Optional[str] = ""
    job_requirements: Optional[str] = ""
    contact_notes: Optional[str] = None

    # Outcome tracking
    response_status: Optional[str] = None
    response_date: Optional[str] = ""

    # Interview tracking
    interview_round: Optional[str] = ""
    interview_type: Optional[str] = ""
    interview_date: Optional[str] = None
    interviewer_name: Optional[str] = ""
    interview_location: Optional[str] = ""
    interview_notes: Optional[str] = ""
    company_research_prompt: Optional[str] = ""
    company_research_notes: Optional[str] = ""
    interview_prep_notes: Optional[str] = ""
    interview_story_bank: Optional[str] = ""
    interview_questions_to_ask: Optional[str] = ""

    # Follow-up / reminder tracking
    follow_up_status: Optional[str] = "Not tracked"
    follow_up_date: Optional[str] = None
    follow_up_notes: Optional[str] = ""
    reminder_status: Optional[str] = "Not tracked"
    reminder_date: Optional[str] = None

    # Archive tracking
    is_archived: Optional[bool] = None
    archived_at: Optional[str] = None


class JobPosting(BaseModel):
    id: str
    title: str
    company: str
    location: str
    description: str = ""
    salary_range: str = ""
    job_type: str = ""
    apply_url: str = ""
    category: str = ""
    source: str = ""
    source_label: str = ""


class DashboardMetricsResponse(BaseModel):
    stage_counts: Dict = Field(default_factory=dict)
    response_tracking: Dict = Field(default_factory=dict)
    velocity: Dict = Field(default_factory=dict)
    stage_conversion: Dict = Field(default_factory=dict)
    total_jobs: int = 0
    saved: int = 0
    applied: int = 0
    interviewing: int = 0
    offers: int = 0
    rejected: int = 0
    responded: int = 0
    response_rate: int = 0


class CompanyResearchRequest(BaseModel):
    prompt_context: str = Field(default="", max_length=600)


class CompanyResearchNotesRequest(BaseModel):
    notes: str = ""
    prompt_context: Optional[str] = None


class CompanyResearchResponse(BaseModel):
    message: str
    notes: str
    job: dict


class InterviewPrepRequest(BaseModel):
    prompt_context: str = Field(default="", max_length=600)


class InterviewPrepResponse(BaseModel):
    message: str
    interview_prep_notes: str
    interview_story_bank: str
    interview_questions_to_ask: str
    job: dict


class ResumeDraftRequest(BaseModel):
    tracked_job_id: Optional[int] = None
    job_title: str = ""
    company: str = ""
    location: str = ""
    description: str = ""
    requirements: str = ""
    additional_context: str = ""


class ResumeDraftResponse(BaseModel):
    resume_draft: str
    based_on_job: dict
    profile_snapshot: dict


class CoverLetterDraftRequest(BaseModel):
    tracked_job_id: Optional[int] = None
    job_title: str = ""
    company: str = ""
    location: str = ""
    description: str = ""
    requirements: str = ""
    additional_context: str = ""


class CoverLetterDraftResponse(BaseModel):
    cover_letter_draft: str
    based_on_job: dict
    profile_snapshot: dict


class DraftImproveRequest(BaseModel):
    document_type: str
    current_draft: str
    action: str
    tracked_job_id: Optional[int] = None
    job_title: str = ""
    company: str = ""
    location: str = ""
    description: str = ""
    requirements: str = ""
    additional_context: str = ""


class DraftImproveResponse(BaseModel):
    improved_draft: str
    action: str
    document_type: str


class DraftSaveRequest(BaseModel):
    document_type: str
    current_draft: str
    tracked_job_id: Optional[int] = None
    job_title: str = ""
    company: str = ""
    location: str = ""
    description: str = ""
    requirements: str = ""
    additional_context: str = ""


class DraftSaveResponse(BaseModel):
    message: str
    document: dict


class UserCreate(BaseModel):
    email: str
    password: str


class UserLogin(BaseModel):
    email: str
    password: str


class Experience(BaseModel):
    title: str = ""
    company: str = ""
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    description: str = ""
    is_current: bool = False


class Education(BaseModel):
    school: str = ""
    degree: str = ""
    field_of_study: str = ""
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    description: str = ""
    is_current: bool = False


class SkillCreate(BaseModel):
    name: str


class CareerPreferences(BaseModel):
    desired_roles: List[str] = Field(default_factory=list)
    preferred_locations: List[str] = Field(default_factory=list)
    employment_types: List[str] = Field(default_factory=list)
    work_setting: str = ""
    salary_expectation: str = ""
    notes: str = ""


class ProfileUpdate(BaseModel):
    name: str = ""
    bio: str = ""
    location: str = ""
    phone: str = ""
    linkedin: str = ""
    experiences: List[Experience] = Field(default_factory=list)
    educations: List[Education] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    career_preferences: CareerPreferences = Field(
        default_factory=CareerPreferences
    )


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


class PasswordResetRequest(BaseModel):
    email: str


class PasswordReset(BaseModel):
    token: str
    new_password: str
