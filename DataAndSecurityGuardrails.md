# Team One Piece: Data and Security Guardrails

## 1. Secret Management
* **Zero-Commit Policy**: The `.env` file must NEVER be committed to GitHub.
* **Template Requirement**: Any new environment variables must be added to `.env.example` with placeholder values (e.g., `DB_PASSWORD=your_password_here`).

## 2. Database Security (MySQL)
* **SQL Injection Prevention**: Use SQLAlchemy ORM or parameterized queries for all database interactions. NEVER use f-strings or manual string concatenation for SQL queries.
* **Credential Safety**: Each developer is responsible for their own local MySQL instance. Do not share root passwords in project files.

## 3. User Data Privacy
* **Password Hashing**: Passwords must be hashed using `bcrypt` (via `passlib`) before being stored in the database.
* **Authentication**: Use JWT (JSON Web Tokens) or secure session cookies for all protected routes.
* **Access Control**: Ensure that a user can only access, edit, or delete their own job applications and profile data.

## 4. API Security (Gemini AI)
* **Server-Side Only**: The `GEMINI_API_KEY` must only be accessed by the backend. It must never be exposed to the frontend/client.