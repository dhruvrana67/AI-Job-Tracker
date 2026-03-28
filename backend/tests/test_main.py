from fastapi.testclient import TestClient
from main import app  # This imports your FastAPI app from main.py

client = TestClient(app)

def test_read_root():
    # 1. Send a request to the home page
    response = client.get("/")
    
    # 2. Check if the status is 200 (Success)
    assert response.status_code == 200
    
    # 3. Check if the "Welcome" message is correct
    assert response.json() == {"message": "Welcome to the Team One Piece API"}

def test_status_endpoint():
    # If you added a /status route earlier, this tests it
    response = client.get("/status")
    assert response.status_code == 200