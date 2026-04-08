from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from jose import JWTError, jwt

from app import config
from app.auth_utils import get_current_user
from app.mock_data import reset_tokens
from app.schemas import (
    PasswordChangeRequest,
    PasswordReset,
    PasswordResetRequest,
    UserCreate,
)


router = APIRouter()


@router.get("/")
def root():
    return {"message": "Job API running"}


@router.post("/register")
def register(user: UserCreate):
    result = config.supabase.table("users").select("email").eq("email", user.email).execute()
    if result.data:
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed = config.pwd_context.hash(user.password)
    config.supabase.table("users").insert(
        {"email": user.email, "hashed_password": hashed}
    ).execute()

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=config.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    token = jwt.encode(
        {"sub": user.email, "exp": expire},
        config.SECRET_KEY,
        algorithm=config.ALGORITHM,
    )

    return {
        "message": "User registered successfully",
        "access_token": token,
        "token_type": "bearer",
    }


@router.post("/login")
def login(user: UserCreate):
    result = config.supabase.table("users").select("*").eq("email", user.email).execute()
    if not result.data or not config.pwd_context.verify(
        user.password, result.data[0]["hashed_password"]
    ):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=config.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    token = jwt.encode(
        {"sub": user.email, "exp": expire},
        config.SECRET_KEY,
        algorithm=config.ALGORITHM,
    )
    return {"access_token": token, "token_type": "bearer"}


@router.post("/forgot-password")
def forgot_password(body: PasswordResetRequest):
    result = config.supabase.table("users").select("email").eq("email", body.email).execute()
    if not result.data:
        raise HTTPException(status_code=404, detail="Email not found")
    expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    token = jwt.encode(
        {"sub": body.email, "exp": expire, "type": "reset"},
        config.SECRET_KEY,
        algorithm=config.ALGORITHM,
    )
    reset_tokens[token] = body.email
    return {"message": "Password reset token generated", "reset_token": token}


@router.post("/reset-password")
def reset_password(body: PasswordReset):
    if body.token not in reset_tokens:
        raise HTTPException(status_code=400, detail="Invalid or expired token")
    try:
        payload = jwt.decode(body.token, config.SECRET_KEY, algorithms=[config.ALGORITHM])
        if payload.get("type") != "reset":
            raise HTTPException(status_code=400, detail="Invalid token type")
        email = payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    config.supabase.table("users").update(
        {"hashed_password": config.pwd_context.hash(body.new_password)}
    ).eq("email", email).execute()
    del reset_tokens[body.token]
    return {"message": "Password reset successfully"}


@router.post("/logout")
def logout(_current_user: str = Depends(get_current_user)):
    return {"message": "Logged out successfully"}


@router.post("/settings/password")
def change_password(
    body: PasswordChangeRequest, current_user: str = Depends(get_current_user)
):
    result = config.supabase.table("users").select("*").eq("email", current_user).execute()
    stored = result.data[0] if result.data else None
    if not stored or not config.pwd_context.verify(
        body.current_password, stored["hashed_password"]
    ):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    config.supabase.table("users").update(
        {"hashed_password": config.pwd_context.hash(body.new_password)}
    ).eq("email", current_user).execute()
    return {"message": "Password updated successfully"}
