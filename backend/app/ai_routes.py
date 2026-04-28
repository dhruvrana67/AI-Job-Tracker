from fastapi import APIRouter, Depends, HTTPException

from app.auth_utils import get_current_user
from app.document_library import build_document_record, build_version, serialize_document
from app.schemas import (
    CoverLetterDraftResponse,
    DraftImproveRequest,
    DraftImproveResponse,
    DraftSaveRequest,
    DraftSaveResponse,
    ResumeDraftRequest,
    ResumeDraftResponse,
)
from app import ai_helpers


router = APIRouter(prefix="/documents", tags=["documents"])


def _friendly_gemini_error(response):
    return ai_helpers._friendly_gemini_error(response)


def _generate_text_with_gemini(prompt: str) -> str:
    return ai_helpers._generate_text_with_gemini(prompt)


@router.post("/resume-draft", response_model=ResumeDraftResponse)
def generate_resume_draft(
    payload: ResumeDraftRequest,
    current_user: str = Depends(get_current_user),
):
    profile = ai_helpers._get_profile_for_user(current_user)
    job_context = ai_helpers._get_job_context(payload, current_user)
    prompt = ai_helpers._build_resume_prompt(profile, job_context)
    resume_draft = _generate_text_with_gemini(prompt)
    if ai_helpers._resume_is_too_short(resume_draft):
        resume_draft = ai_helpers._build_local_resume_draft(profile, job_context)

    return ResumeDraftResponse(
        resume_draft=resume_draft,
        based_on_job=job_context,
        profile_snapshot={
            "name": profile.get("name", ""),
            "skills_count": len(profile.get("skills") or []),
            "experience_count": len(profile.get("experiences") or []),
            "education_count": len(profile.get("educations") or []),
        },
    )


@router.post("/cover-letter-draft", response_model=CoverLetterDraftResponse)
def generate_cover_letter_draft(
    payload: ResumeDraftRequest,
    current_user: str = Depends(get_current_user),
):
    profile = ai_helpers._get_profile_for_user(current_user)
    job_context = ai_helpers._get_job_context(payload, current_user)
    prompt = ai_helpers._build_cover_letter_prompt(profile, job_context)
    cover_letter_draft = _generate_text_with_gemini(prompt)
    if ai_helpers._cover_letter_is_too_short(cover_letter_draft):
        cover_letter_draft = ai_helpers._build_local_cover_letter_draft(
            profile,
            job_context,
        )
    cover_letter_draft = ai_helpers._normalize_cover_letter_text(cover_letter_draft)

    return CoverLetterDraftResponse(
        cover_letter_draft=cover_letter_draft,
        based_on_job=job_context,
        profile_snapshot={
            "name": profile.get("name", ""),
            "skills_count": len(profile.get("skills") or []),
            "experience_count": len(profile.get("experiences") or []),
            "education_count": len(profile.get("educations") or []),
        },
    )


@router.post("/save-draft", response_model=DraftSaveResponse)
def save_draft(
    payload: DraftSaveRequest,
    current_user: str = Depends(get_current_user),
):
    if not payload.current_draft.strip():
        raise HTTPException(status_code=400, detail="Current draft is required.")

    if payload.document_type not in {"resume", "cover_letter"}:
        raise HTTPException(status_code=400, detail="Unsupported document type.")

    job_context = ai_helpers._get_job_context(
        ResumeDraftRequest(
            tracked_job_id=payload.tracked_job_id,
            job_title=payload.job_title,
            company=payload.company,
            location=payload.location,
            description=payload.description,
            requirements=payload.requirements,
            additional_context=payload.additional_context,
        ),
        current_user,
    )
    document = ai_helpers._saved_document_payload(
        current_user=current_user,
        document_type=payload.document_type,
        current_draft=payload.current_draft,
        tracked_job_id=payload.tracked_job_id,
        job_context=job_context,
    )
    try:
        initial_version = build_version(
            title=document["title"],
            version_number=1,
            created_by=current_user,
            content=payload.current_draft.strip(),
            mime_type="text/plain",
            source="draft",
            notes="Saved from AI draft workflow",
        )
        document_record = build_document_record(
            current_user=current_user,
            title=document["title"],
            document_type=payload.document_type,
            status="Draft",
            tags=["ai-generated"],
            versions=[initial_version],
            linked_job_ids=[payload.tracked_job_id] if payload.tracked_job_id is not None else [],
            tracked_job_id=payload.tracked_job_id,
        )
        # Persist job context fields alongside the versioned draft.
        document_record["job_title"] = job_context.get("job_title", "")
        document_record["company"] = job_context.get("company", "")
        document_record["location"] = job_context.get("location", "")
        document_record["description"] = job_context.get("description", "")
        document_record["requirements"] = job_context.get("requirements", "")
        document_record["additional_context"] = job_context.get("additional_context", "")
        result = ai_helpers.config.supabase.table("documents").insert(document_record).execute()
    except Exception as primary_exc:
        legacy_document = ai_helpers._legacy_saved_document_payload(
            current_user=current_user,
            document_type=payload.document_type,
            current_draft=payload.current_draft,
            tracked_job_id=payload.tracked_job_id,
            job_context=job_context,
        )
        # Ensure not-null schema fields are present for older payload shape.
        legacy_document["document_type"] = payload.document_type
        legacy_document["doc_type"] = payload.document_type
        legacy_document["type"] = payload.document_type
        legacy_document["status"] = "Draft"
        legacy_document["tags"] = ["ai-generated"]
        legacy_document["is_archived"] = False
        legacy_document["archived_at"] = ""
        try:
            result = ai_helpers.config.supabase.table("documents").insert(
                legacy_document
            ).execute()
            raw_saved_document = result.data[0] if result.data else legacy_document
            saved_document = serialize_document(
                {
                    **raw_saved_document,
                    "document_type": payload.document_type,
                    "tracked_job_id": payload.tracked_job_id,
                    "location": job_context.get("location", ""),
                    "description": job_context.get("description", ""),
                    "requirements": job_context.get("requirements", ""),
                    "additional_context": job_context.get("additional_context", ""),
                }
            )
        except Exception as legacy_exc:
            raise HTTPException(
                status_code=500,
                detail=(
                    "Unable to save this draft right now. "
                    f"Primary save error: {primary_exc}. "
                    f"Legacy save error: {legacy_exc}."
                ),
            ) from legacy_exc
    else:
        saved_document = serialize_document(result.data[0] if result.data else document_record)
    label = "Resume" if payload.document_type == "resume" else "Cover letter"
    company = job_context.get("company") or "your selected company"

    return DraftSaveResponse(
        message=f"{label} draft saved for {company}.",
        document=saved_document,
    )


@router.post("/improve-draft", response_model=DraftImproveResponse)
def improve_draft(
    payload: DraftImproveRequest,
    current_user: str = Depends(get_current_user),
):
    if not payload.current_draft.strip():
        raise HTTPException(status_code=400, detail="Current draft is required.")

    if payload.document_type not in {"resume", "cover_letter"}:
        raise HTTPException(status_code=400, detail="Unsupported document type.")

    if payload.action not in {"rewrite", "professional", "shorten", "expand"}:
        raise HTTPException(status_code=400, detail="Unsupported improve action.")

    profile = ai_helpers._get_profile_for_user(current_user)
    job_context = ai_helpers._get_job_context(
        ResumeDraftRequest(
            tracked_job_id=payload.tracked_job_id,
            job_title=payload.job_title,
            company=payload.company,
            location=payload.location,
            description=payload.description,
            requirements=payload.requirements,
            additional_context=payload.additional_context,
        ),
        current_user,
    )

    prompt = ai_helpers._build_improve_draft_prompt(
        profile=profile,
        job_context=job_context,
        document_type=payload.document_type,
        current_draft=payload.current_draft,
        action=payload.action,
    )
    improved_draft = _generate_text_with_gemini(prompt)
    if not ai_helpers._is_improved_draft_usable(
        current_draft=payload.current_draft,
        improved_draft=improved_draft,
        action=payload.action,
        document_type=payload.document_type,
    ):
        improved_draft = ai_helpers._build_local_improved_draft(
            current_draft=payload.current_draft,
            action=payload.action,
            document_type=payload.document_type,
            profile=profile,
            job_context=job_context,
        )
    if payload.document_type == "cover_letter":
        improved_draft = ai_helpers._normalize_cover_letter_text(improved_draft)

    return DraftImproveResponse(
        improved_draft=improved_draft,
        action=payload.action,
        document_type=payload.document_type,
    )
