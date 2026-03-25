# AI Prompting and Review Standards: Team One Piece

## 1. Purpose
This document outlines the standards for generating, reviewing, and merging AI-assisted code within the `CS490-Project-One-Piece` repository. The goal is to leverage AI productivity while maintaining high engineering standards and security.

---

## 2. AI Prompting Guidelines
To ensure AI-generated code aligns with our project structure, all team members should follow these prompting standards:

* **Provide Context:** Always include the relevant tech stack (e.g., React, Node.js, PostgreSQL) and existing file structures in the prompt.
* **Define Constraints:** Explicitly state requirements such as "no external libraries," "use functional components," or "include error handling."
* **Iterative Prompting:** Do not accept the first output for complex logic. Refine the code by asking the AI to "optimize for performance" or "add unit tests."
* **Documentation:** AI-generated functions must include standard JSDoc or Docstring comments explaining the logic.

---

## 3. Review Process (Human-in-the-Loop)
**No AI-generated code shall be merged into `main` without a human review.** When reviewing a Pull Request (PR) containing AI code, the reviewer must verify:
1.  **Logic Accuracy:** Does the code actually solve a problem or is it just hallucinating a solution?
2.  **Naming Conventions:** Does the code follow our team's naming style, or did the AI use generic names like `data1` or `tempVar`?
3.  **Redundancy:** Ensure the AI didn't rewrite a function that already exists in our codebase.

---

## 4. Testing Requirements
AI-generated code is prone to edge-case failures. All AI-contributed logic must meet the following:
* **Unit Tests:** Every AI-generated utility function must have a corresponding test case in the `tests/` directory.
* **Local Execution:** The contributor must verify the code runs locally in the development environment before opening a PR.
* **Manual Verification:** For UI components, the contributor must verify the visual output matches the project's UI/UX standards.

---

## 5. Security & Data Guardrails
* **No PII/Secrets:** Never paste API keys, passwords, or personal student data into an AI prompt.
* **Vulnerability Scanning:** Reviewers should check AI code for common security flaws, such as SQL injection or insecure hard-coded values.
* **Library Auditing:** If the AI suggests a new library/package, the team must approve its usage before it is added to `package.json`.

---

## 6. Approval Workflow
1.  **Tagging:** Mark PRs containing significant AI code with the label `ai-generated`.
2.  **Validation:** The PR must pass all CI/CD status checks (Linting/Tests).
3.  **Sign-off:** At least one peer must provide an "Approve" review after performing the checks listed in Section 3.