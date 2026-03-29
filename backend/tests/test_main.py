from fastapi.testclient import TestClient
from main import app  # This is correct ONLY in the test file

client = TestClient(app)

<<<<<<< HEAD
=======

>>>>>>> 014624803ba81a1f4483224f1d3452707a032618
def test_read_main():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"status": "Environment Configured", "api_key_loaded": True}
<<<<<<< HEAD
=======

>>>>>>> 014624803ba81a1f4483224f1d3452707a032618

def test_status_endpoint():
    response = client.get("/status")
    assert response.status_code == 200
