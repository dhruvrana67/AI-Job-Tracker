from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["message"] == "Job API running"


def test_jobs_requires_auth():
    response = client.get("/jobs")
    assert response.status_code == 401


def test_create_job_requires_auth():
    response = client.post("/jobs", json={
        "id": 1, "title": "Dev", "company": "ACME",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    })
    assert response.status_code == 401


def test_user_can_only_see_own_jobs():
    # Register two users
    client.post("/register", json={"email": "user1@test.com", "password": "Password1"})
    client.post("/register", json={"email": "user2@test.com", "password": "Password2"})

    # Login as user1 and create a job
    token1 = client.post("/login", json={
        "email": "user1@test.com", "password": "Password1"
    }).json()["access_token"]
    headers1 = {"Authorization": f"Bearer {token1}"}
    client.post("/jobs", json={
        "id": 1, "title": "User1 Job", "company": "A",
        "location": "NYC", "user_email": "", "stage": "Applied",
        "activity_date": "2024-01-01"
    }, headers=headers1)

    # Login as user2 and verify they cannot see user1's job
    token2 = client.post("/login", json={
        "email": "user2@test.com", "password": "Password2"
    }).json()["access_token"]
    headers2 = {"Authorization": f"Bearer {token2}"}
    jobs = client.get("/jobs", headers=headers2).json()
    assert all(job["user_email"] != "user1@test.com" for job in jobs)
