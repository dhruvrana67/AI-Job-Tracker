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
