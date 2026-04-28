import httpx
import zipfile
from io import BytesIO
from fastapi.testclient import TestClient
from main import app
from app import ai_helpers, config
from app.document_routes import _extract_text_preview
from app.schemas import ResumeDraftRequest

client = TestClient(app)


class DummyUpload:
    def __init__(self, filename: str):
        self.filename = filename


def _make_docx_bytes(text: str) -> bytes:
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body>"
        "</w:document>"
    )
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as docx:
        docx.writestr("word/document.xml", xml)
    return buffer.getvalue()


def test_extract_text_preview_supports_txt_and_docx_uploads():
    assert _extract_text_preview(DummyUpload("notes.txt"), b"Hello from txt") == "Hello from txt"
    assert (
        _extract_text_preview(DummyUpload("resume.docx"), _make_docx_bytes("Hello from docx"))
        == "Hello from docx"
    )


def register_and_login(email: str, password: str = "Password1"):
    client.post("/register", json={"email": email, "password": password})
    token = client.post(
        "/login",
        json={"email": email, "password": password},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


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


def test_save_draft_rejects_other_users_tracked_job():
    owner_headers = register_and_login("save-owner@test.com", "PasswordA1")
    other_headers = register_and_login("save-other@test.com", "PasswordB1")

    client.post(
        "/profile",
        json={"name": "Owner User", "skills": ["Python"]},
        headers=owner_headers,
    )
    client.post(
        "/profile",
        json={"name": "Other User", "skills": ["React"]},
        headers=other_headers,
    )

    create_job_response = client.post(
        "/jobs",
        json={
            "title": "Protected Job",
            "company": "Harbor Labs",
            "location": "Remote",
            "stage": "Saved",
            "activity_date": "2026-04-09",
        },
        headers=owner_headers,
    )
    job_id = create_job_response.json()["job"]["id"]

    response = client.post(
        "/documents/save-draft",
        json={
            "document_type": "resume",
            "current_draft": "Resume draft text",
            "tracked_job_id": job_id,
        },
        headers=other_headers,
    )

    assert response.status_code == 403
    assert response.json()["detail"] == "Access forbidden"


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


def test_documents_list_includes_saved_drafts_with_normalized_type():
    headers = register_and_login("docs-list@test.com")

    config.supabase.table("documents").insert(
        {
            "user_email": "docs-list@test.com",
            "document_type": "resume",
            "content": "Resume draft text",
            "title": "Resume - Frontend Engineer",
        }
    ).execute()
    config.supabase.table("documents").insert(
        {
            "user_email": "docs-list@test.com",
            "doc_type": "cover_letter",
            "content": "Cover letter draft text",
            "title": "Cover Letter - Frontend Engineer",
        }
    ).execute()
    config.supabase.table("documents").insert(
        {
            "user_email": "docs-list@test.com",
            "type": "portfolio",
            "title": "Portfolio 2026",
            "is_archived": True,
        }
    ).execute()

    response = client.get("/documents?type=resume", headers=headers)
    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["document_type"] == "resume"
    assert payload[0]["status"] == "Draft"

    all_documents = client.get("/documents", headers=headers).json()
    returned_titles = {item["title"] for item in all_documents}
    assert "Resume - Frontend Engineer" in returned_titles
    assert "Cover Letter - Frontend Engineer" in returned_titles
    assert "Portfolio 2026" not in returned_titles


def test_document_routes_enforce_ownership_and_missing_records():
    owner_headers = register_and_login("docs-owner@test.com", "PasswordA1")
    other_headers = register_and_login("docs-other@test.com", "PasswordB1")

    document = config.supabase.table("documents").insert(
        {
            "user_email": "docs-owner@test.com",
            "document_type": "resume",
            "title": "Private Resume",
            "content": "private",
        }
    ).execute().data[0]
    document_id = document["id"]

    archive_response = client.post(f"/documents/{document_id}/archive", headers=other_headers)
    assert archive_response.status_code == 403

    rename_response = client.put(
        f"/documents/{document_id}/rename",
        json={"title": "Updated Resume"},
        headers=other_headers,
    )
    assert rename_response.status_code == 403

    missing_response = client.post("/documents/999/archive", headers=owner_headers)
    assert missing_response.status_code == 404
    assert missing_response.json()["detail"] == "Document not found"


def test_document_upload_download_rename_and_duplicate_flow():
    headers = register_and_login("docs-flow@test.com")

    upload_response = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("resume.pdf", b"pdf-bytes", "application/pdf")},
        data={"title": "Spring Resume", "type": "resume", "tags": "ai, internship"},
    )

    assert upload_response.status_code == 200
    uploaded = upload_response.json()["document"]
    assert uploaded["document_type"] == "resume"
    assert uploaded["tags"] == ["ai", "internship"]

    rename_response = client.put(
        f"/documents/{uploaded['id']}/rename",
        json={"title": "Spring Resume Final"},
        headers=headers,
    )
    assert rename_response.status_code == 200
    assert rename_response.json()["document"]["title"] == "Spring Resume Final"

    download_response = client.get(
        f"/documents/{uploaded['id']}/download",
        headers=headers,
    )
    assert download_response.status_code == 200
    assert "https://storage.test/" in download_response.json()["download_url"]

    duplicate_response = client.post(
        f"/documents/{uploaded['id']}/duplicate",
        headers=headers,
    )
    assert duplicate_response.status_code == 200
    duplicated = duplicate_response.json()["document"]
    assert duplicated["title"] == "Copy of Spring Resume Final"
    assert duplicated["document_type"] == "resume"
    assert duplicated["status"] == "Draft"


def test_duplicate_saved_draft_preserves_content_and_context():
    headers = register_and_login("docs-duplicate@test.com")

    original = config.supabase.table("documents").insert(
        {
            "user_email": "docs-duplicate@test.com",
            "document_type": "cover_letter",
            "title": "Cover Letter - Platform Engineer",
            "content": "Tailored cover letter",
            "tracked_job_id": 7,
            "job_title": "Platform Engineer",
            "company": "Acme",
        }
    ).execute().data[0]

    response = client.post(
        f"/documents/{original['id']}/duplicate",
        headers=headers,
    )

    assert response.status_code == 200
    duplicated = response.json()["document"]
    assert duplicated["document_type"] == "cover_letter"
    assert duplicated["content"] == "Tailored cover letter"
    assert duplicated["tracked_job_id"] == 7
    assert duplicated["company"] == "Acme"


def test_rename_document_rejects_blank_title():
    headers = register_and_login("docs-blank@test.com")

    document = config.supabase.table("documents").insert(
        {
            "user_email": "docs-blank@test.com",
            "document_type": "resume",
            "title": "Original Title",
        }
    ).execute().data[0]

    response = client.put(
        f"/documents/{document['id']}/rename",
        json={"title": "   "},
        headers=headers,
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Document title is required"


def test_document_library_supports_versions_linking_and_archive_views():
    headers = register_and_login("docs-library@test.com")

    job_response = client.post(
        "/jobs",
        json={
            "title": "Platform Engineer",
            "company": "Northwind",
            "location": "Remote",
            "user_email": "",
            "stage": "Applied",
            "activity_date": "2026-04-20",
        },
        headers=headers,
    )
    job_id = job_response.json()["job"]["id"]

    upload_response = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("portfolio.pdf", b"portfolio-bytes", "application/pdf")},
        data={
            "title": "Portfolio Packet",
            "type": "portfolio",
            "status": "Ready",
            "tags": "portfolio, onsite",
            "job_id": str(job_id),
        },
    )
    assert upload_response.status_code == 200
    uploaded = upload_response.json()["document"]
    assert uploaded["linked_job_ids"] == [job_id]
    assert uploaded["tracked_job_id"] == job_id
    assert uploaded["version_count"] == 1
    assert uploaded["library_visibility"] == "active"
    assert uploaded["is_visible_in_library"] is True

    version_response = client.post(
        f"/documents/{uploaded['id']}/versions/text",
        json={"content": "Updated talking points", "notes": "Tailored for final round"},
        headers=headers,
    )
    assert version_response.status_code == 200
    versioned = version_response.json()["document"]
    assert versioned["version_count"] == 2
    latest_version_id = versioned["current_version_id"]

    metadata_response = client.put(
        f"/documents/{uploaded['id']}/metadata",
        json={
            "document_type": "portfolio",
            "status": "Submitted",
            "tags": ["portfolio", "final-round"],
        },
        headers=headers,
    )
    assert metadata_response.status_code == 200
    assert metadata_response.json()["document"]["status"] == "Submitted"
    assert metadata_response.json()["document"]["tags"] == ["portfolio", "final-round"]

    linked_documents = client.get(f"/documents?job_id={job_id}", headers=headers)
    assert linked_documents.status_code == 200
    assert len(linked_documents.json()) == 1

    download_response = client.get(
        f"/documents/{uploaded['id']}/download?version_id={latest_version_id}",
        headers=headers,
    )
    assert download_response.status_code == 200
    assert download_response.json()["download_url"].startswith("data:text/plain")

    unlink_response = client.post(
        f"/documents/{uploaded['id']}/unlink",
        json={"job_id": job_id},
        headers=headers,
    )
    assert unlink_response.status_code == 200
    assert unlink_response.json()["document"]["linked_job_ids"] == []
    assert unlink_response.json()["document"]["tracked_job_id"] is None

    archive_response = client.post(f"/documents/{uploaded['id']}/archive", headers=headers)
    assert archive_response.status_code == 200
    assert archive_response.json()["document"]["library_visibility"] == "archived"
    assert archive_response.json()["document"]["is_visible_in_library"] is False

    active_documents = client.get("/documents", headers=headers).json()
    assert all(document["id"] != uploaded["id"] for document in active_documents)

    archived_documents = client.get("/documents?archived_only=true", headers=headers).json()
    assert any(document["id"] == uploaded["id"] for document in archived_documents)
