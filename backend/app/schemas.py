from typing import List, Optional

from pydantic import BaseModel


class Job(BaseModel):
    id: Optional[int] = None
    title: str
    company: str
    location: str
    user_email: Optional[str] = None
    stage: str
    activity_date: str
    deadline: Optional[str] = None
    contact_notes: Optional[str] = None
    response_status: Optional[str] = ""
    response_date: Optional[str] = ""


class DashboardMetricsResponse(BaseModel):
    stage_counts: dict
    response_tracking: dict


class JobPosting(BaseModel):
    # Use string IDs so internships and new-grad sources can be prefixed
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
    desired_roles: List[str] = []
    preferred_locations: List[str] = []
    employment_types: List[str] = []
    work_setting: str = ""
    salary_expectation: str = ""
    notes: str = ""


class ProfileUpdate(BaseModel):
    name: str = ""
    bio: str = ""
    location: str = ""
    phone: str = ""
    linkedin: str = ""
    experiences: List[Experience] = []
    educations: List[Education] = []
    skills: List[str] = []
    career_preferences: CareerPreferences = CareerPreferences()


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str


class PasswordResetRequest(BaseModel):
    email: str


class PasswordReset(BaseModel):
    token: str
    new_password: str
