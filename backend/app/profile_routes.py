from fastapi import APIRouter, Depends, HTTPException

from app import config
from app.auth_utils import get_current_user
from app.schemas import CareerPreferences, ProfileUpdate, SkillCreate


router = APIRouter()


@router.get("/profile")
def get_profile(current_user: str = Depends(get_current_user)):
    try:
        result = (
            config.supabase.table("profiles")
            .select("*")
            .eq("user_email", current_user)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Profile fetch failed: {exc}")
    if not result.data:
        return {}
    row = result.data[0]
    row.pop("user_email", None)
    row["experiences"] = row.get("experiences") or []
    row["educations"] = row.get("educations") or []
    row["skills"] = row.get("skills") or []
    row["career_preferences"] = row.get("career_preferences") or CareerPreferences().model_dump()
    return row


@router.get("/skills")
def get_skills(_current_user: str = Depends(get_current_user)):
    try:
        result = config.supabase.table("skills").select("*").execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Skills fetch failed: {exc}")
    names = sorted([row.get("name", "") for row in result.data if row.get("name")], key=str.lower)
    return names


@router.post("/skills")
def create_skill(skill: SkillCreate, _current_user: str = Depends(get_current_user)):
    name = skill.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Skill name is required")

    try:
        existing = config.supabase.table("skills").select("*").eq("name", name).execute()
        if existing.data:
            return {"name": existing.data[0]["name"], "message": "Skill already exists"}

        result = config.supabase.table("skills").insert({"name": name}).execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Skill creation failed: {exc}")

    return {"name": result.data[0]["name"], "message": "Skill created successfully"}


@router.post("/profile")
def update_profile(profile: ProfileUpdate, current_user: str = Depends(get_current_user)):
    data = profile.model_dump()
    data["user_email"] = current_user
    try:
        config.supabase.table("profiles").upsert(data, on_conflict="user_email").execute()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Profile update failed: {exc}")
    return {"message": "Profile updated successfully"}
