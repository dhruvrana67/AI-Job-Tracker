from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    # Change the assertion to match what main.py actually returns
    assert response.json()["message"] == "Job API running"
