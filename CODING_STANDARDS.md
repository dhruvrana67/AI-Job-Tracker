# Team One Piece: Engineering Coding Standards
    
    ## 1. Repository & Folder Structure
    We utilize a Monorepo pattern to maintain the full stack in a single location.
    * **/backend**: FastAPI (Python) source code and tests.
    * **/frontend**: React (Vite) source code and tests.
    * **.github/workflows**: CI/CD pipeline configurations.
    * **Root Level**: Configuration files governing the entire project (e.g., `.gitignore`, `.env.example`).
    
    ## 2. Naming Conventions
    Consistency across languages is maintained using the following styles:
    
    ### Python (Backend)
    * **Files/Modules**: `snake_case.py` (e.g., `auth_routes.py`)
    * **Functions/Variables**: `snake_case` (e.g., `get_user_by_id`)
    * **Classes**: `PascalCase` (e.g., `UserSchema`)
    * **Constants**: `UPPER_SNAKE_CASE` (e.g., `MAX_RETRY_ATTEMPTS`)
    
    ### JavaScript/React (Frontend)
    * **Components**: `PascalCase.jsx` (e.g., `RegistrationForm.jsx`)
    * **Hooks**: `camelCase` beginning with 'use' (e.g., `useAuth.js`)
    * **Variables/Functions**: `camelCase` (e.g., `handleSubmit`)
    * **CSS Classes**: `kebab-case` (e.g., `.submit-button`)
    
    ## 3. Linting & Formatting
    Code must pass the automated quality gates in our CI Pipeline.
    * **Python**: Follow PEP 8 standards using `flake8`. 
        * *Requirement*: Files must end with a single newline and contain no trailing whitespace.
    * **React**: Use Prettier for consistent formatting with 2-space indentation.
    
    ## 4. Error Handling Style
    ### Backend (FastAPI)
    Use FastAPI’s `HTTPException` to ensure the frontend receives standardized status codes and details.
    ```python
    from fastapi import HTTPException
    
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    ```
    
    ### Frontend (React)
    Use `try/catch` blocks for all API calls. Errors must be displayed to the user via UI components rather than only logged to the console.
    
    ## 5. API Response Conventions
    All backend responses must follow a predictable JSON structure:
    
    * **Success**:
        ```json
        { "status": "success", "data": { ... } }
        ```
    * **Error**:
        ```json
        { "status": "error", "message": "Explanation of the failure" }
        ```
    
