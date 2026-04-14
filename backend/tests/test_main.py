import httpx
from fastapi.testclient import TestClient
from main import app
from app import ai_helpers, config
from app.schemas import ResumeDraftRequest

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


def test_user_b_cannot_delete_user_a_job():
    client.post("/register", json={"email": "delete-a@test.com", "password": "PasswordA1"})
    client.post("/register", json={"email": "delete-b@test.com", "password": "PasswordB1"})

    token_a = client.post("/login", json={
        "email": "delete-a@test.com", "password": "PasswordA1"
    }).json()["access_token"]
    create_resp = client.post("/jobs", json={
        "title": "Private Job", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers={"Authorization": f"Bearer {token_a}"})
    job_id = create_resp.json()["job"]["id"]

    token_b = client.post("/login", json={
        "email": "delete-b@test.com", "password": "PasswordB1"
    }).json()["access_token"]
    res = client.delete(
        f"/jobs/{job_id}",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert res.status_code == 403


def test_user_can_delete_own_job():
    client.post("/register", json={"email": "delete-own@test.com", "password": "Password1"})

    token = client.post("/login", json={
        "email": "delete-own@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    create_resp = client.post("/jobs", json={
        "title": "Delete Me", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers)
    job_id = create_resp.json()["job"]["id"]

    config.supabase.table("job_events").insert({
        "job_id": job_id,
        "event_type": "STAGE_CHANGE",
        "old_stage": "Saved",
        "new_stage": "Applied",
    }).execute()
    config.supabase.table("documents").insert({
        "user_email": "delete-own@test.com",
        "document_type": "resume",
        "content": "draft",
        "tracked_job_id": job_id,
        "title": "Resume - Delete Me",
    }).execute()
    config.supabase.table("documents").insert({
        "user_email": "delete-own@test.com",
        "doc_type": "cover_letter",
        "content": "draft",
        "job_id": job_id,
        "title": "Cover Letter - Delete Me",
    }).execute()

    res = client.delete(f"/jobs/{job_id}", headers=headers)
    assert res.status_code == 200

    jobs = client.get("/jobs", headers=headers).json()
    assert all(job["id"] != job_id for job in jobs)
    events = (
        config.supabase.table("job_events")
        .select("*")
        .eq("job_id", job_id)
        .execute()
        .data
    )
    tracked_documents = (
        config.supabase.table("documents")
        .select("*")
        .eq("tracked_job_id", job_id)
        .execute()
        .data
    )
    legacy_documents = (
        config.supabase.table("documents")
        .select("*")
        .eq("job_id", job_id)
        .execute()
        .data
    )
    assert events == []
    assert tracked_documents == []
    assert legacy_documents == []


def test_user_can_archive_and_restore_own_job():
    client.post("/register", json={"email": "archive-own@test.com", "password": "Password1"})

    token = client.post("/login", json={
        "email": "archive-own@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    create_resp = client.post("/jobs", json={
        "title": "Archive Me", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers)
    job_id = create_resp.json()["job"]["id"]

    archive_res = client.post(f"/jobs/{job_id}/archive", headers=headers)
    assert archive_res.status_code == 200
    archived_job = archive_res.json()["job"]
    assert archived_job["is_archived"] is True
    assert archived_job["archived_at"]

    active_jobs = client.get("/jobs", headers=headers).json()
    assert all(job["id"] != job_id for job in active_jobs)

    archived_jobs = client.get("/jobs?archived_only=true", headers=headers).json()
    assert any(job["id"] == job_id for job in archived_jobs)

    restore_res = client.post(f"/jobs/{job_id}/restore", headers=headers)
    assert restore_res.status_code == 200
    restored_job = restore_res.json()["job"]
    assert restored_job["is_archived"] is False
    assert restored_job["archived_at"] == ""

    active_jobs = client.get("/jobs", headers=headers).json()
    assert any(job["id"] == job_id for job in active_jobs)


def test_user_b_cannot_archive_user_a_job():
    client.post("/register", json={"email": "archive-a@test.com", "password": "PasswordA1"})
    client.post("/register", json={"email": "archive-b@test.com", "password": "PasswordB1"})

    token_a = client.post("/login", json={
        "email": "archive-a@test.com", "password": "PasswordA1"
    }).json()["access_token"]
    create_resp = client.post("/jobs", json={
        "title": "Private Archive", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers={"Authorization": f"Bearer {token_a}"})
    job_id = create_resp.json()["job"]["id"]

    token_b = client.post("/login", json={
        "email": "archive-b@test.com", "password": "PasswordB1"
    }).json()["access_token"]
    res = client.post(
        f"/jobs/{job_id}/archive",
        headers={"Authorization": f"Bearer {token_b}"},
    )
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


def test_job_response_tracking_defaults_and_stage_update():
    client.post("/register", json={"email": "response@test.com", "password": "Password1"})
    token = client.post(
        "/login",
        json={"email": "response@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    create_response = client.post(
        "/jobs",
        json={
            "title": "Backend Engineer",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Applied",
            "activity_date": "2026-04-10",
        },
        headers=headers,
    )
    assert create_response.status_code == 200
    job = create_response.json()["job"]
    assert job["response_status"] == "Awaiting Response"
    assert job["response_date"] == ""

    update_response = client.put(
        f"/jobs/{job['id']}",
        json={
            "title": "Backend Engineer",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Interviewing",
            "activity_date": "2026-04-10",
            "response_status": "",
            "response_date": "",
        },
        headers=headers,
    )
    assert update_response.status_code == 200
    updated_job = update_response.json()["job"]
    assert updated_job["response_status"] == "Responded"
    assert updated_job["response_date"] == ""


def test_dashboard_metrics_returns_stage_counts_and_response_tracking():
    client.post("/register", json={"email": "metrics@test.com", "password": "Password1"})
    token = client.post(
        "/login",
        json={"email": "metrics@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    jobs = [
        {
            "title": "Saved Role",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Saved",
            "activity_date": "2026-04-10",
            "response_status": "",
            "response_date": "",
        },
        {
            "title": "Applied Role",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Applied",
            "activity_date": "2026-04-10",
            "response_status": "Awaiting Response",
            "response_date": "",
        },
        {
            "title": "Interview Role",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Interviewing",
            "activity_date": "2026-04-10",
            "response_status": "Responded",
            "response_date": "2026-04-11",
        },
        {
            "title": "Offer Role",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Offer",
            "activity_date": "2026-04-10",
            "response_status": "Responded",
            "response_date": "2026-04-12",
        },
    ]

    for job in jobs:
        response = client.post("/jobs", json=job, headers=headers)
        assert response.status_code == 200

    metrics_response = client.get("/dashboard/metrics", headers=headers)
    assert metrics_response.status_code == 200
    payload = metrics_response.json()
    assert payload["stage_counts"] == {
        "total": 4,
        "saved": 1,
        "applied": 1,
        "interviewing": 1,
        "offers": 1,
        "rejected": 0,
        "archived": 0,
    }
    assert payload["response_tracking"] == {
        "active_pipeline": 3,
        "responded": 2,
        "awaiting_response": 1,
        "response_rate": 67,
    }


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
    assert payload["cover_letter_draft"].endswith("Sincerely,\nCover User.")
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


def test_save_draft_uses_manual_job_context():
    client.post("/register", json={"email": "save-manual@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "save-manual@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Save Manual User",
        "skills": ["React"],
    }, headers=headers)

    response = client.post("/documents/save-draft", json={
        "document_type": "resume",
        "current_draft": "Resume draft text",
        "job_title": "Frontend Engineer Intern",
        "company": "Acme",
        "location": "Remote",
        "description": "Build polished interfaces",
        "requirements": "React",
        "additional_context": "Product-focused team",
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload["document"]["document_type"] == "resume"
    assert payload["document"]["content"] == "Resume draft text"
    assert payload["document"]["job_title"] == "Frontend Engineer Intern"
    assert payload["document"]["company"] == "Acme"
    assert payload["message"] == "Resume draft saved for Acme."


def test_save_draft_can_use_tracked_job_context():
    client.post("/register", json={"email": "save-tracked@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "save-tracked@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Save Tracked User",
        "skills": ["Python"],
    }, headers=headers)

    create_job_response = client.post("/jobs", json={
        "title": "Backend Engineer",
        "company": "Harbor Labs",
        "location": "Remote",
        "stage": "Saved",
        "activity_date": "2026-04-09",
        "contact_notes": "Focus on API design",
    }, headers=headers)
    job_id = create_job_response.json()["job"]["id"]

    response = client.post("/documents/save-draft", json={
        "document_type": "cover_letter",
        "current_draft": "Cover letter draft text",
        "tracked_job_id": job_id,
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload["document"]["tracked_job_id"] == job_id
    assert payload["document"]["job_title"] == "Backend Engineer"
    assert payload["document"]["additional_context"] == "Focus on API design"
    assert payload["message"] == "Cover letter draft saved for Harbor Labs."


def test_improve_resume_draft_uses_requested_action(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "improve@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "improve@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Improve User",
        "bio": "Builder",
        "skills": ["React"],
    }, headers=headers)

    captured = {}

    def fake_generate(prompt):
        captured["prompt"] = prompt
        return (
            "Improve User\n"
            "PROFESSIONAL SUMMARY\n"
            "Improved draft content with stronger language.\n"
            "EDUCATION\n"
            "State University\n"
            "EXPERIENCE\n"
            "Software Engineer Intern\n"
            "SKILLS\n"
            "React"
        )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", fake_generate)

    response = client.post("/documents/improve-draft", json={
        "document_type": "resume",
        "current_draft": "Basic draft content",
        "action": "professional",
        "job_title": "Software Engineer",
        "company": "Acme"
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert "Improved draft content with stronger language." in payload["improved_draft"]
    assert payload["action"] == "professional"
    assert "Requested action:\nprofessional" in captured["prompt"]


def test_tracked_job_context_strips_links_from_additional_context():
    email = "context-clean@test.com"
    current_user = email
    config.supabase.table("jobs").insert(
        {
            "title": "USA Engineering Internships",
            "company": "Shopify",
            "location": "Remote in USA",
            "user_email": email,
            "stage": "Saved",
            "activity_date": "2026-04-10",
            "contact_notes": (
                "[Internships] External apply: "
                "https://www.shopify.com/careers/usa-engineering-internships"
            ),
        }
    ).execute()
    job = (
        config.supabase.table("jobs")
        .select("*")
        .eq("user_email", email)
        .eq("company", "Shopify")
        .order("id", desc=True)
        .limit(1)
        .execute()
        .data[0]
    )

    context = ai_helpers._get_job_context(
        ResumeDraftRequest(tracked_job_id=job["id"]),
        current_user,
    )

    assert "http" not in context["additional_context"]
    assert "Internships" not in context["additional_context"]
    assert context["additional_context"] == "External apply"


def test_improve_draft_falls_back_when_model_output_is_too_short(monkeypatch):
    from app import ai_routes

    client.post("/register", json={"email": "improve-fallback@test.com", "password": "Password1"})
    token = client.post("/login", json={
        "email": "improve-fallback@test.com", "password": "Password1"
    }).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post("/profile", json={
        "name": "Improve Fallback",
        "bio": "Builder",
        "skills": ["React"],
    }, headers=headers)

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: "short")

    response = client.post("/documents/improve-draft", json={
        "document_type": "cover_letter",
        "current_draft": "I am interested in this role.",
        "action": "expand",
        "job_title": "Software Engineer",
        "company": "Acme"
    }, headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert "Dear Hiring Team at Acme," in payload["improved_draft"]
    assert "Sincerely," in payload["improved_draft"]
    assert "This opportunity stands out to me" in payload["improved_draft"]


def test_resume_expand_falls_back_when_model_barely_changes_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "resume-expand@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "resume-expand@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Resume Expand User",
            "bio": "Computer science student with internship and project experience.",
            "skills": ["React", "Python", "TensorFlow"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": "Built internal features and collaborated with engineers",
                }
            ],
            "educations": [
                {
                    "school": "NJIT",
                    "degree": "Bachelor of Science",
                    "field_of_study": "Computer Science",
                }
            ],
        },
        headers=headers,
    )

    current_draft = (
        "Resume Expand User\n"
        "PROFESSIONAL SUMMARY\n"
        "Computer science student interested in software roles.\n"
        "EDUCATION\n"
        "NJIT\n"
        "EXPERIENCE\n"
        "Software Intern\n"
        "SKILLS\n"
        "React, Python"
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: current_draft)

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "resume",
            "current_draft": current_draft,
            "action": "expand",
            "job_title": "Software Engineer",
            "company": "Acme",
            "requirements": "building reliable software and collaborating across teams",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["improved_draft"]) > len(current_draft)
    assert "Built experience relevant to Software Engineer expectations" in payload[
        "improved_draft"
    ]
    assert "Technical: React, Python, TensorFlow" in payload["improved_draft"]


def test_resume_shorten_falls_back_when_summary_is_not_shorter(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "resume-shorten@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "resume-shorten@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Resume Shorten User",
            "bio": (
                "Computer science student with internship, project, and "
                "collaborative software experience"
            ),
            "skills": ["React", "Python", "TensorFlow"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": "Built internal features and supported engineering updates",
                }
            ],
            "educations": [
                {
                    "school": "NJIT",
                    "degree": "Bachelor of Science",
                    "field_of_study": "Computer Science",
                }
            ],
        },
        headers=headers,
    )

    current_draft = (
        "Resume Shorten User\n"
        "PROFESSIONAL SUMMARY\n"
        "Computer science student with internship, project, and collaborative "
        "software experience. Prepared to contribute in Software Engineer "
        "opportunities at Acme with a professional, dependable approach to "
        "execution. Brings strengths in React, Python, TensorFlow.\n"
        "EDUCATION\n"
        "NJIT\n"
        "EXPERIENCE\n"
        "Software Intern\n"
        "SKILLS\n"
        "React, Python, TensorFlow"
    )

    monkeypatch.setattr(
        ai_routes,
        "_generate_text_with_gemini",
        lambda _prompt: (
            "Resume Shorten User\n"
            "PROFESSIONAL SUMMARY\n"
            "Computer science student with internship, project, and collaborative "
            "software experience. Prepared to contribute in Software Engineer "
            "opportunities at Acme with a professional, dependable approach to "
            "execution. Brings strengths in React, Python.\n"
            "EDUCATION\n"
            "NJIT\n"
            "EXPERIENCE\n"
            "Software Intern\n"
            "SKILLS\n"
            "React, Python"
        ),
    )

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "resume",
            "current_draft": current_draft,
            "action": "shorten",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["improved_draft"]) < len(current_draft)
    assert (
        "Prepared to contribute in Software Engineer opportunities at Acme."
        in payload["improved_draft"]
    )


def test_cover_letter_expand_falls_back_when_model_barely_changes_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "cover-expand@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "cover-expand@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Cover Expand User",
            "bio": "Computer science student with project experience.",
            "skills": ["React", "Python"],
        },
        headers=headers,
    )

    current_draft = (
        "Dear Hiring Team at Acme,\n\n"
        "I am interested in the Software Engineer role.\n\n"
        "Thank you for your consideration.\n\n"
        "Sincerely,\n"
        "Cover Expand User"
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: current_draft)

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": current_draft,
            "action": "expand",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["improved_draft"]) > len(current_draft)
    assert "This opportunity stands out to me" in payload["improved_draft"]
    assert payload["improved_draft"] != current_draft


def test_cover_letter_professional_fallback_changes_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "cover-prof@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "cover-prof@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Cover Letter User",
            "bio": "Computer science student with project experience.",
            "skills": ["React", "Python"],
        },
        headers=headers,
    )

    current_draft = (
        "Dear Hiring Team at Acme,\n\n"
        "I am interested in the Software Engineer role.\n\n"
        "Thank you.\n\n"
        "Sincerely,\n"
        "Cover Letter User"
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: current_draft)

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": current_draft,
            "action": "professional",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["improved_draft"] != current_draft
    assert "I am pleased to submit my application" in payload["improved_draft"]


def test_cover_letter_expand_fallback_grows_already_long_draft(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "cover-expand-long@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "cover-expand-long@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Long Expand User",
            "bio": "Computer science student with internship and project experience.",
            "skills": ["React", "Python", "TensorFlow"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": (
                        "supported engineering work, documented updates, and "
                        "collaborated with teammates on product improvements"
                    ),
                }
            ],
        },
        headers=headers,
    )

    current_draft = (
        "Dear Hiring Team at Acme,\n\n"
        "I am excited to apply for the Software Engineer role at Acme because "
        "it aligns with my background and long-term goals.\n\n"
        "Through my internship and project work, I have built experience in "
        "problem-solving, collaboration, and delivering dependable technical "
        "work in team environments.\n\n"
        "My academic background and technical skills have prepared me to keep "
        "learning quickly and contribute thoughtfully in a professional "
        "environment.\n\n"
        "Thank you for your time and consideration.\n\n"
        "Sincerely,\n"
        "Long Expand User"
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: current_draft)

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": current_draft,
            "action": "expand",
            "job_title": "Software Engineer",
            "company": "Acme",
            "requirements": "building reliable software and collaborating across teams",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["improved_draft"]) > len(current_draft)
    assert "This opportunity stands out to me" in payload["improved_draft"]
    assert payload["improved_draft"].count("\n\n") > current_draft.count("\n\n")


def test_cover_letter_shorten_fallback_shortens_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "cover-short@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "cover-short@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Cover Short User",
            "bio": "Computer science student with project experience.",
            "skills": ["React", "Python"],
        },
        headers=headers,
    )

    current_draft = (
        "Dear Hiring Team at Acme,\n\n"
        "I am very excited to apply for the Software Engineer role because it "
        "matches my interests and skills very closely.\n\n"
        "I have built experience through coursework, projects, and internships "
        "that helped me grow technically and professionally.\n\n"
        "I would be grateful for the opportunity to contribute to your team.\n\n"
        "Sincerely,\n"
        "Cover Short User"
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: current_draft)

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": current_draft,
            "action": "shorten",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert len(payload["improved_draft"]) < len(current_draft)
    assert "I am applying for the Software Engineer position." in payload["improved_draft"]


def test_rewrite_improve_falls_back_when_model_barely_changes_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "improve-rewrite@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "improve-rewrite@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Rewrite User",
            "bio": "Computer science student with software project experience.",
            "skills": ["React", "Python"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": "built features and documented updates",
                }
            ],
        },
        headers=headers,
    )

    current_draft = (
        "Dear Hiring Team at Acme,\n\n"
        "I am interested in the Software Engineer role at Acme.\n\n"
        "My background has helped me build useful technical and collaborative "
        "skills.\n\n"
        "Thank you for your time.\n\n"
        "Sincerely,\n"
        "Rewrite User"
    )

    monkeypatch.setattr(
        ai_routes,
        "_generate_text_with_gemini",
        lambda _prompt: (
            "Dear Hiring Team at Acme,\n\n"
            "I am very interested in the Software Engineer role at Acme.\n\n"
            "My background has helped me build useful technical and collaborative "
            "skills.\n\n"
            "Thank you for your time.\n\n"
            "Sincerely,\n"
            "Rewrite User"
        ),
    )

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": current_draft,
            "action": "rewrite",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["improved_draft"] != current_draft
    assert "I am writing to apply for the Software Engineer role at Acme." in payload[
        "improved_draft"
    ]


def test_rewrite_improve_second_attempt_changes_when_first_fallback_is_reused(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "repeat-rewrite@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "repeat-rewrite@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Repeat Rewrite User",
            "bio": "Computer science student with software project experience.",
            "skills": ["React", "Python"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": "built features and documented updates",
                }
            ],
        },
        headers=headers,
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: "tiny change")

    first_response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": (
                "Dear Hiring Team at Acme,\n\n"
                "I am interested in the Software Engineer role at Acme.\n\n"
                "My background has helped me build useful technical and collaborative skills.\n\n"
                "Thank you for your time.\n\n"
                "Sincerely,\n"
                "Repeat Rewrite User"
            ),
            "action": "rewrite",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert first_response.status_code == 200
    first_draft = first_response.json()["improved_draft"]

    second_response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "cover_letter",
            "current_draft": first_draft,
            "action": "rewrite",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert second_response.status_code == 200
    second_draft = second_response.json()["improved_draft"]
    assert second_draft != first_draft
    assert "I am eager to be considered for the Software Engineer role at Acme." in second_draft


def test_rewrite_improve_multiple_attempts_keep_changing_fallback_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "repeat-many-rewrite@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "repeat-many-rewrite@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Repeat Many User",
            "bio": "Computer science student with software project experience.",
            "skills": ["React", "Python"],
            "experiences": [
                {
                    "title": "Software Intern",
                    "company": "Northwind",
                    "description": "built features and documented updates",
                }
            ],
        },
        headers=headers,
    )

    monkeypatch.setattr(ai_routes, "_generate_text_with_gemini", lambda _prompt: "tiny change")

    drafts = [
        (
            "Dear Hiring Team at Acme,\n\n"
            "I am interested in the Software Engineer role at Acme.\n\n"
            "My background has helped me build useful technical and collaborative skills.\n\n"
            "Thank you for your time.\n\n"
            "Sincerely,\n"
            "Repeat Many User"
        )
    ]

    for _ in range(4):
        response = client.post(
            "/documents/improve-draft",
            json={
                "document_type": "cover_letter",
                "current_draft": drafts[-1],
                "action": "rewrite",
                "job_title": "Software Engineer",
                "company": "Acme",
            },
            headers=headers,
        )

        assert response.status_code == 200
        drafts.append(response.json()["improved_draft"])

    for index in range(1, len(drafts)):
        assert drafts[index] != drafts[index - 1]


def test_professional_improve_falls_back_when_model_barely_changes_text(monkeypatch):
    from app import ai_routes

    client.post(
        "/register",
        json={"email": "improve-professional@test.com", "password": "Password1"},
    )
    token = client.post(
        "/login",
        json={"email": "improve-professional@test.com", "password": "Password1"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    client.post(
        "/profile",
        json={
            "name": "Improve Professional",
            "bio": "Computer science student with software project experience.",
            "skills": ["React", "Python"],
        },
        headers=headers,
    )

    monkeypatch.setattr(
        ai_routes,
        "_generate_text_with_gemini",
        lambda _prompt: (
            "Improve Professional\n"
            "PROFESSIONAL SUMMARY\n"
            "Basic draft content with only a tiny wording change.\n"
            "EDUCATION\n"
            "State University\n"
            "EXPERIENCE\n"
            "Intern\n"
            "SKILLS\n"
            "React, Python"
        ),
    )

    response = client.post(
        "/documents/improve-draft",
        json={
            "document_type": "resume",
            "current_draft": (
                "Improve Professional\n"
                "PROFESSIONAL SUMMARY\n"
                "Basic draft content.\n"
                "EDUCATION\n"
                "State University\n"
                "EXPERIENCE\n"
                "Intern\n"
                "SKILLS\n"
                "React, Python"
            ),
            "action": "professional",
            "job_title": "Software Engineer",
            "company": "Acme",
        },
        headers=headers,
    )

    assert response.status_code == 200
    payload = response.json()
    assert "Offering relevant experience and technical skills" in payload["improved_draft"]
