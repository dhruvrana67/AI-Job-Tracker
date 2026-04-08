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


class JobPosting(BaseModel):
    # Use string IDs so internships and new-grad sources can be prefixed and avoid collisions
    id: str

    title: str
    company: str
    location: str

    # Optional display fields
    description: str = ""
    salary_range: str = ""
    job_type: str = ""

    # External apply link
    apply_url: str = ""

    # Extra metadata for filters / labels
    category: str = ""
    source: str = ""         # internships | new_grad
    source_label: str = ""   # Human-friendly source label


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