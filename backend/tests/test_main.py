from fastapi.testclient import TestClient
from main import app, GEMINI_API_KEY  # Add GEMINI_API_KEY to imports

client = TestClient(app)


def test_read_root():
    # 1. Send a request to the home page
    response = client.get("/")
    # 2. Check if the status is 200 (Success)
    assert response.status_code == 200
    # 3. Check if the "Welcome" message is correct
    assert response.json() == {
        "status": "Environment Configured",
        "api_key_loaded": bool(GEMINI_API_KEY)
    }


def test_status_endpoint():
    # If you added a /status route earlier, this tests it
    response = client.get("/status")
    assert response.status_code == 200
    