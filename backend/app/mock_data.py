from typing import List

from app.schemas import JobPosting


job_postings: List[JobPosting] = [
    JobPosting(
        id=1,
        title="Software Engineer",
        company="One Piece Tech",
        location="Remote",
        salary_range="$120k - $150k",
        job_type="Full-time",
        description="Build the next generation of pirate tracking software.",
    ),
    JobPosting(
        id=2,
        title="Frontend Developer",
        company="Gringotts",
        location="London, UK",
        salary_range="£80k - £100k",
        job_type="Contract",
        description="Secure UI development for wizarding bank portals.",
    ),
    JobPosting(
        id=3,
        title="Data Scientist",
        company="Capsule Corp",
        location="West City",
        salary_range="$140k - $180k",
        job_type="Full-time",
        description="Analyze dragon radar signals and energy fluctuations.",
    ),
    JobPosting(
        id=4,
        title="UI/UX Designer",
        company="Hooli",
        location="Palo Alto, CA",
        salary_range="$110k - $140k",
        job_type="Full-time",
        description="Designing the 'Box' interface for enterprise storage.",
    ),
    JobPosting(
        id=5,
        title="Backend Engineer",
        company="Pied Piper",
        location="Remote",
        salary_range="$130k - $165k",
        job_type="Full-time",
        description="Optimizing middle-out compression algorithms.",
    ),
]

reset_tokens: dict = {}
