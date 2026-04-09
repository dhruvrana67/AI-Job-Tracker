# Temporary in-memory store for password reset tokens.
# The old mock job_postings list is no longer needed because postings now come
# from external sources inside app/job_routes.py.

reset_tokens: dict = {}
