from fastapi import FastAPI

app = FastAPI()


@app.get("/")
def read_root():
    return {"message": "Welcome to the Team One Piece API"}


@app.get("/status")
def get_status():
    return {"status": "online", "version": "1.0.0"}
