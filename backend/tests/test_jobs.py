from fastapi.testclient import TestClient
from main import app
from app import config

client = TestClient(app)


def register_and_login(email: str, password: str = "Password1"):
    client.post("/register", json={"email": email, "password": password})
    token = client.post(
        "/login",
        json={"email": email, "password": password},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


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
    headers_a = register_and_login("usera@test.com", "PasswordA1")
    create_resp = client.post("/jobs", json={
        "title": "A Job", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers_a)
    job_id = create_resp.json()["job"]["id"]

    headers_b = register_and_login("userb@test.com", "PasswordB1")
    res = client.put(f"/jobs/{job_id}", json={
        "title": "Hacked", "company": "B",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers_b)
    assert res.status_code == 403


def test_user_b_cannot_view_user_a_job():
    headers_a = register_and_login("view-job-a@test.com", "PasswordA1")
    headers_b = register_and_login("view-job-b@test.com", "PasswordB1")

    create_resp = client.post(
        "/jobs",
        json={
            "title": "Private Job",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Saved",
            "activity_date": "2024-01-01",
        },
        headers=headers_a,
    )
    job_id = create_resp.json()["job"]["id"]

    response = client.get(f"/jobs/{job_id}", headers=headers_b)
    assert response.status_code == 403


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


def test_user_b_cannot_view_user_a_job_events():
    headers_a = register_and_login("events-a@test.com", "PasswordA1")
    headers_b = register_and_login("events-b@test.com", "PasswordB1")

    create_resp = client.post(
        "/jobs",
        json={
            "title": "Private Event Job",
            "company": "A",
            "location": "NYC",
            "user_email": "",
            "stage": "Applied",
            "activity_date": "2024-01-01",
        },
        headers=headers_a,
    )
    job_id = create_resp.json()["job"]["id"]

    response = client.get(f"/jobs/{job_id}/events", headers=headers_b)
    assert response.status_code == 403


def test_job_events_returns_404_when_job_does_not_exist():
    headers = register_and_login("missing-events@test.com")

    response = client.get("/jobs/999/events", headers=headers)
    assert response.status_code == 404
    assert response.json()["detail"] == "Job not found"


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
    assert updated_job["response_date"]
    assert updated_job["interview_date"]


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

    created_job_ids = []
    for job in jobs:
        response = client.post("/jobs", json=job, headers=headers)
        assert response.status_code == 200
        created_job_ids.append(response.json()["job"]["id"])

    archive_response = client.post(f"/jobs/{created_job_ids[0]}/archive", headers=headers)
    assert archive_response.status_code == 200

    metrics_response = client.get("/dashboard/metrics", headers=headers)
    assert metrics_response.status_code == 200
    payload = metrics_response.json()
    assert payload["stage_counts"] == {
        "total": 3,
        "saved": 0,
        "applied": 1,
        "interviewing": 1,
        "offers": 1,
        "rejected": 0,
        "archived": 1,
    }
    assert payload["response_tracking"] == {
        "active_pipeline": 3,
        "responded": 2,
        "awaiting_response": 1,
        "response_rate": 67,
    }


def test_saved_to_applied_transition_updates_activity_date_for_velocity():
    headers = register_and_login("saved-to-applied@test.com")

    create_response = client.post(
        "/jobs",
        json={
            "title": "Saved Role",
            "company": "Acme",
            "location": "Remote",
            "user_email": "",
            "stage": "Saved",
            "activity_date": "2026-04-01",
        },
        headers=headers,
    )
    assert create_response.status_code == 200
    job = create_response.json()["job"]

    update_response = client.put(
        f"/jobs/{job['id']}",
        json={
            **job,
            "stage": "Applied",
        },
        headers=headers,
    )
    assert update_response.status_code == 200
    updated_job = update_response.json()["job"]
    assert updated_job["activity_date"] != "2026-04-01"


def test_company_research_is_persisted_and_metrics_include_velocity():
    headers = register_and_login("analytics@test.com")

    create_response = client.post(
        "/jobs",
        json={
            "title": "Backend Engineer",
            "company": "Northwind",
            "location": "Remote",
            "user_email": "",
            "stage": "Offer",
            "activity_date": "2026-04-01",
            "response_status": "Responded",
            "response_date": "2026-04-05",
        },
        headers=headers,
    )
    assert create_response.status_code == 200
    job_id = create_response.json()["job"]["id"]

    config.supabase.table("job_events").insert(
        {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": "Saved",
            "new_stage": "Applied",
            "created_at": "2026-04-02T12:00:00+00:00",
        }
    ).execute()
    config.supabase.table("job_events").insert(
        {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": "Applied",
            "new_stage": "Interviewing",
            "created_at": "2026-04-03T12:00:00+00:00",
        }
    ).execute()
    config.supabase.table("job_events").insert(
        {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": "Interviewing",
            "new_stage": "Offer",
            "created_at": "2026-04-06T12:00:00+00:00",
        }
    ).execute()

    research_response = client.post(
        f"/jobs/{job_id}/company-research",
        json={"prompt_context": "Focus on product direction and backend architecture."},
        headers=headers,
    )
    assert research_response.status_code == 200
    notes = research_response.json()["notes"]
    assert notes

    job = client.get(f"/jobs/{job_id}", headers=headers).json()
    assert job["company_research_prompt"] == "Focus on product direction and backend architecture."
    assert job["company_research_notes"] == notes

    edited_notes = f"{notes}\n\nManual follow-up: ask about platform ownership."
    update_response = client.put(
        f"/jobs/{job_id}/company-research",
        json={
            "prompt_context": job["company_research_prompt"],
            "notes": edited_notes,
        },
        headers=headers,
    )
    assert update_response.status_code == 200
    assert update_response.json()["message"] == "Company research notes saved successfully."
    assert update_response.json()["notes"] == edited_notes

    updated_job = client.get(f"/jobs/{job_id}", headers=headers).json()
    assert updated_job["company_research_prompt"] == job["company_research_prompt"]
    assert updated_job["company_research_notes"] == edited_notes

    metrics_response = client.get("/dashboard/metrics", headers=headers)
    assert metrics_response.status_code == 200
    metrics = metrics_response.json()
    assert metrics["stage_conversion"]["saved_to_applied"]["completed"] == 1
    assert metrics["stage_conversion"]["applied_to_interview"]["completed"] == 1
    assert metrics["stage_conversion"]["interview_to_offer"]["completed"] == 1
    assert metrics["velocity"]["saved_to_applied_avg_days"] >= 0
    assert metrics["velocity"]["applied_to_interview_avg_days"] >= 0


def test_dashboard_metrics_do_not_go_negative_when_activity_date_is_later():
    headers = register_and_login("timeline-fix@test.com")

    create_response = client.post(
        "/jobs",
        json={
            "title": "Platform Engineer",
            "company": "Northwind",
            "location": "Remote",
            "user_email": "",
            "stage": "Applied",
            "activity_date": "2026-04-10",
            "response_status": "Awaiting Response",
            "response_date": "",
        },
        headers=headers,
    )
    assert create_response.status_code == 200
    job_id = create_response.json()["job"]["id"]

    config.supabase.table("jobs").update(
        {
            "created_at": "2026-04-01T12:00:00+00:00",
            "updated_at": "2026-04-10T12:00:00+00:00",
        }
    ).eq("id", job_id).execute()

    config.supabase.table("job_events").insert(
        {
            "job_id": job_id,
            "event_type": "STAGE_CHANGE",
            "old_stage": "Saved",
            "new_stage": "Applied",
            "created_at": "2026-04-02T12:00:00+00:00",
        }
    ).execute()

    metrics_response = client.get("/dashboard/metrics", headers=headers)
    assert metrics_response.status_code == 200
    metrics = metrics_response.json()
    assert metrics["velocity"]["saved_to_applied_avg_days"] == 1.0
    assert metrics["velocity"]["response_avg_days"] >= 0


def test_dashboard_metrics_infer_velocity_from_job_dates_without_stage_events():
    headers = register_and_login("velocity-fallback@test.com")

    create_response = client.post(
        "/jobs",
        json={
            "title": "Analytics Engineer",
            "company": "Northwind",
            "location": "Remote",
            "user_email": "",
            "stage": "Offer",
            "activity_date": "2026-04-01",
            "response_status": "Responded",
            "response_date": "2026-04-20",
            "interview_date": "2026-04-14",
        },
        headers=headers,
    )
    assert create_response.status_code == 200
    job_id = create_response.json()["job"]["id"]

    config.supabase.table("jobs").update(
        {
            "created_at": "2026-03-30T12:00:00+00:00",
            "updated_at": "2026-04-20T12:00:00+00:00",
        }
    ).eq("id", job_id).execute()

    metrics_response = client.get("/dashboard/metrics", headers=headers)
    assert metrics_response.status_code == 200
    metrics = metrics_response.json()
    assert metrics["velocity"]["saved_to_applied_avg_days"] == 1.5
    assert metrics["velocity"]["applied_to_interview_avg_days"] == 13.0
    assert metrics["velocity"]["interview_to_offer_avg_days"] == 6.0
    assert metrics["velocity"]["response_avg_days"] == 19.0
