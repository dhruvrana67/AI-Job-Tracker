from fastapi.testclient import TestClient
from main import app  # This is correct ONLY in the test file

client = TestClient(app)


def test_read_main():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "Environment Configured", "api_key_loaded": True}


def test_status_endpoint():
    response = client.get("/status")
    assert response.status_code == 200
