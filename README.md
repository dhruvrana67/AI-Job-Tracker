# CS490-Project-One-Piece
## Setup
1. **Clone the repository.**
2. **Environment Variables:**
   - Copy `.env.example` to a new file named `.env`.
   - Add your `GEMINI_API_KEY` to the `.env` file.
3. **Backend Dependencies:**
   - `cd backend`
   - Create and activate your virtual environment.
   - `pip install -r requirements.txt`
4. **Frontend Dependencies:**
   - `cd frontend`
   - `npm install`


## How to Run Locally
1. **Backend:** `cd backend && venv\Scripts\activate && uvicorn main:app --reload`
2. **Frontend:** `cd frontend && npm run dev`

## How to Test
1. **Backend:** `cd backend && pytest`
2. **Frontend:** `cd frontend && npm test`
