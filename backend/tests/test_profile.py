from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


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
