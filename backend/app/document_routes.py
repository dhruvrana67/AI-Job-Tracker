import os
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app import config
from app.api_utils import require_owned_record
from app.auth_utils import get_current_user

router = APIRouter()


def _normalized_document_type(document: dict) -> str:
    return (
        document.get("document_type")
        or document.get("doc_type")
        or document.get("type")
        or ""
    )


def _serialize_document(document: dict) -> dict:
    normalized = dict(document)
    document_type = _normalized_document_type(document)
    normalized["document_type"] = document_type
    if document_type and not normalized.get("type"):
        normalized["type"] = document_type
    normalized["status"] = normalized.get("status") or "Draft"
    normalized["tags"] = normalized.get("tags") or []
    normalized["is_archived"] = bool(normalized.get("is_archived"))
    return normalized


def _require_owned_document(
    document_id: int,
    current_user: str,
    *,
    columns: str = "*",
) -> dict:
    return require_owned_record(
        "documents",
        id_value=document_id,
        current_user=current_user,
        resource_name="Document",
        columns=columns,
    )


@router.post("/documents/{document_id}/archive")
def archive_document(document_id: int, current_user: str = Depends(get_current_user)):
    _require_owned_document(document_id, current_user, columns="user_email")

    result = (
        config.supabase.table("documents")
        .update({"is_archived": True})
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document archived",
        "document": _serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/restore")
def restore_document(document_id: int, current_user: str = Depends(get_current_user)):
    _require_owned_document(document_id, current_user, columns="user_email")

    result = (
        config.supabase.table("documents")
        .update({"is_archived": False})
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document restored",
        "document": _serialize_document(result.data[0]),
    }


class DocumentRenameRequest(BaseModel):
    title: str


@router.put("/documents/{document_id}/rename")
def rename_document(
    document_id: int,
    payload: DocumentRenameRequest,
    current_user: str = Depends(get_current_user),
):
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Document title is required")

    _require_owned_document(document_id, current_user, columns="user_email")
    result = (
        config.supabase.table("documents")
        .update({"title": title})
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document renamed successfully",
        "document": _serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/duplicate")
def duplicate_document(document_id: int, current_user: str = Depends(get_current_user)):
    original_doc = _require_owned_document(document_id, current_user)
    document_type = _normalized_document_type(original_doc)

    duplicate_data = {
        "user_email": current_user,
        "title": f"Copy of {original_doc.get('title', 'Untitled')}",
        "type": document_type or original_doc.get("type"),
        "document_type": document_type,
        "doc_type": original_doc.get("doc_type") or document_type,
        "status": "Draft",
        "tags": original_doc.get("tags", []),
        "is_archived": False,
        "content": original_doc.get("content", ""),
        "file_path": original_doc.get("file_path"),
        "tracked_job_id": original_doc.get("tracked_job_id"),
        "job_id": original_doc.get("job_id"),
        "job_title": original_doc.get("job_title", ""),
        "company": original_doc.get("company", ""),
        "location": original_doc.get("location", ""),
        "description": original_doc.get("description", ""),
        "requirements": original_doc.get("requirements", ""),
        "additional_context": original_doc.get("additional_context", ""),
    }

    result = config.supabase.table("documents").insert(duplicate_data).execute()

    return {
        "message": "Document duplicated successfully",
        "document": _serialize_document(result.data[0]),
    }


@router.get("/documents")
def get_documents(
    q: Optional[str] = Query(None, description="Search by title"),
    doc_type: Optional[str] = Query(None, alias="type"),
    status: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("updated_at"),
    sort_order: Optional[str] = Query("desc"),
    current_user: str = Depends(get_current_user),
):
    result = (
        config.supabase.table("documents")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    documents = [_serialize_document(doc) for doc in (result.data or [])]
    documents = [doc for doc in documents if not doc.get("is_archived")]

    if doc_type:
        documents = [d for d in documents if d.get("document_type") == doc_type]
    if status:
        documents = [d for d in documents if d.get("status") == status]
    if tag:
        documents = [
            d for d in documents
            if tag.lower() in [t.lower() for t in (d.get("tags") or [])]
        ]
    if q:
        needle = q.lower()
        documents = [d for d in documents if needle in (d.get("title") or "").lower()]

    reverse_sort = sort_order.lower() == "desc"
    if sort_by == "title":
        documents = sorted(
            documents,
            key=lambda d: (d.get("title") or "").lower(),
            reverse=reverse_sort,
        )
    else:
        documents = sorted(
            documents,
            key=lambda d: d.get("updated_at") or d.get("created_at") or d.get("id") or 0,
            reverse=reverse_sort,
        )

    return documents


@router.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    doc_type: str = Form(alias="type"),
    tags: Optional[str] = Form(None),
    current_user: str = Depends(get_current_user),
):
    allowed_extensions = {".pdf", ".docx", ".txt"}
    _, file_ext = os.path.splitext(file.filename or "")
    cleaned_title = title.strip()
    normalized_doc_type = doc_type.strip()

    if not cleaned_title:
        raise HTTPException(status_code=400, detail="Document title is required")
    if not normalized_doc_type:
        raise HTTPException(status_code=400, detail="Document type is required")

    if file_ext.lower() not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. Only PDF, DOCX, and TXT are allowed."
        )

    file_bytes = await file.read()
    unique_filename = f"{current_user}/{uuid.uuid4()}{file_ext}"

    try:
        config.supabase.storage.from_("documents").upload(
            path=unique_filename,
            file=file_bytes,
            file_options={"content-type": file.content_type}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(e)}")

    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []

    doc_record = {
        "user_email": current_user,
        "title": cleaned_title,
        "type": normalized_doc_type,
        "document_type": normalized_doc_type,
        "status": "Draft",
        "tags": tag_list,
        "is_archived": False,
        "file_path": unique_filename,
    }

    result = config.supabase.table("documents").insert(doc_record).execute()

    return {
        "message": "Document uploaded successfully",
        "document": _serialize_document(result.data[0]),
    }


@router.get("/documents/{document_id}/download")
def download_document(document_id: int, current_user: str = Depends(get_current_user)):
    document = _require_owned_document(
        document_id,
        current_user,
        columns="user_email, file_path",
    )

    file_path = document.get("file_path")
    if not file_path:
        raise HTTPException(status_code=404, detail="No file found for this document")

    try:
        response = config.supabase.storage.from_("documents").create_signed_url(
            file_path,
            60,
            download=True
        )

        signed_url = response.get("signedURL")
        if not signed_url:
            raise ValueError("Supabase did not return a signed URL")

        return {"download_url": signed_url}

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to generate download link: {str(e)}"
        )
