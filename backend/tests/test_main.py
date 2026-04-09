import httpx
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


# Happy-path
def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["message"] == "Job API running"


# Non-happy-path
def test_jobs_requires_auth():
    response = client.get("/jobs")
    assert response.status_code == 401


# Non-happy-path
def test_create_job_requires_auth():
    response = client.post("/jobs", json={
        "id": 1, "title": "Dev", "company": "ACME",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    })
    assert response.status_code == 401


# Ownership - 403 deny
def test_user_b_cannot_modify_user_a_job():
    client.post("/register", json={"email": "usera@test.com", "password": "PasswordA1"})
    client.post("/register", json={"email": "userb@test.com", "password": "PasswordB1"})

    token_a = client.post("/login", json={
        "email": "usera@test.com", "password": "PasswordA1"
    }).json()["access_token"]
    create_resp = client.post("/jobs", json={
        "title": "A Job", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers={"Authorization": f"Bearer {token_a}"})
    job_id = create_resp.json()["job"]["id"]

    token_b = client.post("/login", json={
        "email": "userb@test.com", "password": "PasswordB1"
    }).json()["access_token"]
    res = client.put(f"/jobs/{job_id}", json={
        "title": "Hacked", "company": "B",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers={"Authorization": f"Bearer {token_b}"})
    assert res.status_code == 403


# Ownership - isolation
def test_user_can_only_see_own_jobs():
    client.post("/register", json={"email": "user1@test.com", "password": "Password1"})
    client.post("/register", json={"email": "user2@test.com", "password": "Password2"})

    token1 = client.post("/login", json={
        "email": "user1@test.com", "password": "Password1"
    }).json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}
    client.post("/jobs", json={
        "id": 1, "title": "User1 Job", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers1)

    token2 = client.post("/login", json={
        "email": "user2@test.com", "password": "Password2"
    }).json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}
    jobs = client.get("/jobs", headers=headers2).json()
    assert all(job["user_email"] != "user1@test.com" for job in jobs)


def test_profile_experiences_round_trip():
    client.post("/register", json={"email": "profile@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "profile@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "name": "Test User",
        "bio": "Builder",
        "location": "NYC",
        "phone": "555-1212",
        "linkedin": "https://linkedin.com/in/test",
        "experiences": [
            {
                "title": "Software Engineer",
                "company": "One Piece Tech",
                "location": "Remote",
                "start_date": "2024-01-01",
                "end_date": "",
                "description": "Built frontend features",
                "is_current": True
            }
        ]
    }

    save_response = client.post("/profile", json=payload, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["experiences"] == payload["experiences"]


def test_profile_defaults_experiences_to_empty_list():
    client.post("/register", json={"email": "empty-profile@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "empty-profile@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    save_response = client.post("/profile", json={
        "name": "",
        "bio": "",
        "location": "",
        "phone": "",
        "linkedin": ""
    }, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["experiences"] == []


def test_profile_educations_round_trip():
    client.post("/register", json={"email": "education@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "education@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "name": "Student User",
        "bio": "Learner",
        "location": "Boston",
        "phone": "555-3434",
        "linkedin": "https://linkedin.com/in/student",
        "educations": [
            {
                "school": "One Piece University",
                "degree": "Bachelor of Science",
                "field_of_study": "Computer Science",
                "location": "Remote",
                "start_date": "2022-08-01",
                "end_date": "",
                "description": "Focused on software engineering",
                "is_current": True
            }
        ]
    }

    save_response = client.post("/profile", json=payload, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["educations"] == payload["educations"]


def test_profile_defaults_educations_to_empty_list():
    client.post("/register", json={"email": "empty-education@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "empty-education@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    save_response = client.post("/profile", json={
        "name": "",
        "bio": "",
        "location": "",
        "phone": "",
        "linkedin": ""
    }, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["educations"] == []


def test_profile_skills_round_trip():
    client.post("/register", json={"email": "skills@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "skills@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "name": "Skilled User",
        "bio": "Builder",
        "location": "Remote",
        "phone": "555-4545",
        "linkedin": "https://linkedin.com/in/skills",
        "skills": ["React", "FastAPI", "TypeScript"]
    }

    save_response = client.post("/profile", json=payload, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["skills"] == payload["skills"]


def test_profile_defaults_skills_to_empty_list():
    client.post("/register", json={"email": "empty-skills@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "empty-skills@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    save_response = client.post("/profile", json={
        "name": "",
        "bio": "",
        "location": "",
        "phone": "",
        "linkedin": ""
    }, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["skills"] == []


def test_skills_catalog_round_trip():
    client.post("/register", json={"email": "catalog@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "catalog@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post("/skills", json={"name": "React"}, headers=headers)
    assert create_response.status_code == 200
    assert create_response.json()["name"] == "React"

    list_response = client.get("/skills", headers=headers)
    assert list_response.status_code == 200
    assert "React" in list_response.json()


def test_profile_career_preferences_round_trip():
    client.post("/register", json={"email": "preferences@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "preferences@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "name": "Preference User",
        "bio": "Planner",
        "location": "New York",
        "phone": "555-9898",
        "linkedin": "https://linkedin.com/in/preferences",
        "career_preferences": {
            "desired_roles": ["Software Engineer", "Frontend Engineer"],
            "preferred_locations": ["Remote", "New York, NY"],
            "employment_types": ["Full-time", "Internship"],
            "work_setting": "Hybrid",
            "salary_expectation": "$100k+",
            "notes": "Looking for product-focused teams"
        }
    }

    save_response = client.post("/profile", json=payload, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["career_preferences"] == payload["career_preferences"]


def test_profile_defaults_career_preferences():
    client.post("/register", json={"email": "empty-preferences@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "empty-preferences@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    save_response = client.post("/profile", json={
        "name": "",
        "bio": "",
        "location": "",
        "phone": "",
        "linkedin": ""
    }, headers=headers)
    assert save_response.status_code == 200

    profile_response = client.get("/profile", headers=headers)
    assert profile_response.status_code == 200
    assert profile_response.json()["career_preferences"] == {
        "desired_roles": [],
        "preferred_locations": [],
        "employment_types": [],
        "work_setting": "",
        "salary_expectation": "",
        "notes": "",
    }


def test_resume_draft_requires_profile(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "resume-missing@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "resume-missing@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda prompt: "resume")

    response = client.post("/documents/resume-draft", json={
        "job_title": "Software Engineer Intern",
        "company": "Acme"
    }, headers=headers)

    assert response.status_code == 400
    assert "Complete your profile" in response.json()["detail"]


def test_resume_draft_uses_manual_job_context(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "resume@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "resume@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Resume User",
        "bio": "Frontend-focused builder",
        "location": "New York, NY",
        "phone": "5551234567",
        "linkedin": "https://linkedin.com/in/resume-user",
        "skills": ["React", "FastAPI"],
        "experiences": [
            {
                "title": "Software Engineer Intern",
                "company": "One Piece Tech",
                "location": "Remote",
                "start_date": "2024-06-01",
                "end_date": "2024-08-01",
                "description": "Built dashboards and API integrations",
                "is_current": False
            }
        ]
    }, headers=headers)

    captured = {}

    def fake_generate(prompt):
        captured["prompt"] = prompt
        return "Resume User\nProfessional Summary\nTailored draft"

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", fake_generate)

    response = client.post("/documents/resume-draft", json={
        "job_title": "Frontend Engineer Intern",
        "company": "Acme",
        "location": "San Francisco, CA",
        "description": "Build polished user interfaces",
        "requirements": "React, APIs, testing",
        "additional_context": "Prioritize product sense"
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert "PROFESSIONAL SUMMARY" in payload["resume_draft"]
    assert "PERSONAL INFORMATION" not in payload["resume_draft"]
    assert payload["based_on_job"]["company"] == "Acme"
    assert payload["profile_snapshot"]["skills_count"] == 2
    assert "Frontend Engineer Intern" in captured["prompt"]
    assert "Resume User" in captured["prompt"]


def test_resume_draft_can_use_tracked_job(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "tracked-resume@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "tracked-resume@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Tracked User",
        "bio": "Backend engineer",
        "location": "Boston, MA",
        "phone": "",
        "linkedin": "",
        "skills": ["Python", "FastAPI"]
    }, headers=headers)

    create_job_response = client.post("/jobs", json={
        "title": "Backend Engineer",
        "company": "Harbor Labs",
        "location": "Remote",
        "stage": "Saved",
        "activity_date": "2026-04-09",
        "contact_notes": "Needs API design and database skills"
    }, headers=headers)
    job_id = create_job_response.json()["job"]["id"]

    monkeypatch.setattr(
        ai_routes,
        "_generate_text_with_gemini",
        lambda prompt: "Tracked User\nExperience\nTailored for Harbor Labs",
    )

    response = client.post("/documents/resume-draft", json={
        "tracked_job_id": job_id
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload["based_on_job"]["job_title"] == "Backend Engineer"
    assert payload["based_on_job"]["additional_context"] == "Needs API design and database skills"


def test_resume_draft_returns_friendly_quota_message(monkeypatch):
    from fastapi import HTTPException
    from app import ai_routes

    client.post("/register", json={"email": "quota@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "quota@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Quota User",
        "skills": ["Python"]
    }, headers=headers)

    def fail_generate(_prompt):
        raise HTTPException(
            status_code=502,
            detail=(
                "Gemini quota is exhausted right now. Please retry later "
                "or check your Gemini quota and billing."
            ),
        )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", fail_generate)

    response = client.post("/documents/resume-draft", json={
        "job_title": "Software Engineer",
        "company": "Acme"
    }, headers=headers)

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "Gemini quota is exhausted right now. Please retry later "
        "or check your Gemini quota and billing."
    )


def test_invalid_api_key_message_is_human_readable():
    from app.ai_routes import _friendly_gemini_error

    request = httpx.Request("POST", "https://example.com")
    response = httpx.Response(
        400,
        request=request,
        json={
            "error": {
                "status": "INVALID_ARGUMENT",
                "message": "API key not valid. Please pass a valid API key.",
            }
        },
    )

    assert _friendly_gemini_error(response) == (
        "Your Gemini API key is invalid. Update GEMINI_API_KEY "
        "in the repo root .env file and restart the backend."
    )


def test_resume_draft_falls_back_when_model_output_is_too_short(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "fallback@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "fallback@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Jay Rana",
        "bio": "CS student building full-stack applications.",
        "location": "NJ",
        "phone": "1234567890",
        "linkedin": "https://linkedin.com/in/jayrana",
        "skills": ["React"],
        "experiences": [
            {
                "title": "Teaching Assistant",
                "company": "State University",
                "location": "NJ",
                "start_date": "2025-01",
                "end_date": "",
                "description": "Supported students in programming assignments and debugging.",
                "is_current": True
            }
        ],
        "educations": [
            {
                "school": "State University",
                "degree": "BS",
                "field_of_study": "Computer Science",
                "location": "NJ",
                "start_date": "2022-09",
                "end_date": "2026-05",
                "description": "Focused on software engineering coursework.",
                "is_current": False
            }
        ]
    }, headers=headers)

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: "Jay Rana\n\n**")

    response = client.post("/documents/resume-draft", json={
        "job_title": "Software Engineer",
        "company": "Google"
    }, headers=headers)

    assert response.status_code == 200
    draft = response.json()["resume_draft"]
    assert "Jay Rana" in draft
    assert "PROFESSIONAL SUMMARY" in draft
    assert "EDUCATION" in draft
    assert "EXPERIENCE" in draft
    assert "SKILLS" in draft
    assert "PERSONAL INFORMATION" not in draft


def test_cover_letter_draft_uses_manual_job_context(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "cover@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "cover@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Cover User",
        "bio": "Computer science student with full-stack project experience.",
        "location": "New York, NY",
        "phone": "5551234567",
        "linkedin": "https://linkedin.com/in/cover-user",
        "skills": ["React", "FastAPI"],
        "experiences": [
            {
                "title": "Software Engineer Intern",
                "company": "One Piece Tech",
                "location": "Remote",
                "start_date": "2024-06-01",
                "end_date": "2024-08-01",
                "description": "Built dashboards and API integrations",
                "is_current": False
            }
        ]
    }, headers=headers)

    captured = {}

    def fake_generate(prompt):
        captured["prompt"] = prompt
        return (
            "Dear Hiring Team at Acme,\n\n"
            "I am excited to apply for the Frontend Engineer Intern role.\n\n"
            "Sincerely,\nCover User"
        )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", fake_generate)

    response = client.post("/documents/cover-letter-draft", json={
        "job_title": "Frontend Engineer Intern",
        "company": "Acme",
        "description": "Build polished user interfaces",
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert "Dear Hiring Team at Acme" in payload["cover_letter_draft"]
    assert payload["based_on_job"]["company"] == "Acme"
    assert "Frontend Engineer Intern" in captured["prompt"]


def test_cover_letter_falls_back_when_model_output_is_too_short(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "cover-fallback@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "cover-fallback@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Jay Rana",
        "bio": "CS student building full-stack applications.",
        "location": "NJ",
        "phone": "1234567890",
        "linkedin": "https://linkedin.com/in/jayrana",
        "skills": ["React"],
        "experiences": [
            {
                "title": "Teaching Assistant",
                "company": "State University",
                "location": "NJ",
                "start_date": "2025-01",
                "end_date": "",
                "description": "Supported students in programming assignments and debugging.",
                "is_current": True
            }
        ]
    }, headers=headers)

    monkeypatch.setattr(
        ai_routes,
        "_generate_text_with_gemini",
        lambda _prompt: "Dear Team,\nThanks,\nJay",
    )

    response = client.post("/documents/cover-letter-draft", json={
        "job_title": "Software Engineer",
        "company": "Google"
    }, headers=headers)

    assert response.status_code == 200
    draft = response.json()["cover_letter_draft"]
    assert "Dear Hiring Team at Google," in draft
    assert "Sincerely," in draft
    assert "Jay Rana" in draft
