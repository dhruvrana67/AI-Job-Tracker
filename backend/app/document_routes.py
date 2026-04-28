import os
import uuid
from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app import config
from app.api_utils import require_owned_record
from app.auth_utils import get_current_user
from app.document_library import (
    build_document_record,
    build_duplicate_document,
    build_version,
    normalize_document_type_value,
    normalize_status,
    normalize_tags,
    serialize_document,
    utc_now_iso,
)

router = APIRouter()

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB


# ──────────────────────────────────────────────
# Request schemas
# ──────────────────────────────────────────────

class DocumentRenameRequest(BaseModel):
    title: str


class DocumentMetadataRequest(BaseModel):
    document_type: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[list[str]] = None


class DocumentTextVersionRequest(BaseModel):
    content: str
    notes: Optional[str] = ""
    status: Optional[str] = None


class DocumentJobLinkRequest(BaseModel):
    job_id: int


# ──────────────────────────────────────────────
# Ownership helpers
# ──────────────────────────────────────────────

def _get_owned_document(document_id: int, user: str, columns: str = "*") -> dict:
    return require_owned_record(
        "documents",
        id_value=document_id,
        current_user=user,
        resource_name="Document",
        columns=columns,
    )


def _get_owned_job(job_id: int, user: str, columns: str = "*") -> dict:
    cols = columns
    if columns != "*" and "user_email" not in columns:
        cols = f"{columns}, user_email"
    return require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=user,
        resource_name="Job",
        columns=cols,
    )


# ──────────────────────────────────────────────
# Upload validation
# ──────────────────────────────────────────────

def _validate_file(file: UploadFile, data: bytes) -> None:
    _, ext = os.path.splitext(file.filename or "")
    if ext.lower() not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, DOCX, and TXT files are allowed.",
        )
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=400,
            detail="File exceeds the 5 MB size limit.",
        )


# ==========================================
# TASK S3-006: LIBRARY FILTERING & SORTING
# ==========================================

@router.get("/documents")
def get_documents(
    # These Query parameters automatically capture values from the URL like ?status=Ready
    q: Optional[str] = Query(None, description="Search by title"),
    doc_type: Optional[str] = Query(None, alias="type"),
    status: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    job_id: Optional[int] = Query(None),
    include_archived: bool = Query(False),
    archived_only: bool = Query(False),
    sort_by: Optional[str] = Query("updated_at"),
    sort_order: Optional[str] = Query("desc"),
    current_user: str = Depends(get_current_user),
):
    # 1. Fetch absolutely all documents that belong to this user from Supabase
    result = (
        config.supabase.table("documents")
        .select("*")
        .eq("user_email", current_user)
        .execute()
    )
    # Serialize them into standard Python dictionaries
    documents = [serialize_document(doc) for doc in (result.data or [])]

    # 2. Filter out archived documents based on the boolean query parameters
    if archived_only:
        documents = [doc for doc in documents if doc.get("is_archived")]
    elif not include_archived:
        documents = [doc for doc in documents if not doc.get("is_archived")]

    # 3. Apply standard filters. If a parameter was provided in the URL,
    # we rebuild the list to only include documents that match that exact parameter.
    if doc_type:
        normalized_type = normalize_document_type_value(doc_type)
        documents = [doc for doc in documents if doc.get("document_type") == normalized_type]

    if status:
        documents = [doc for doc in documents if doc.get("status") == status]

    if tag:
        # Converts tags to lowercase for a case-insensitive check
        documents = [
            doc for doc in documents
            if tag.lower() in [item.lower() for item in (doc.get("tags") or [])]
        ]

    if job_id is not None:
        documents = [
            doc for doc in documents
            if job_id in (doc.get("linked_job_ids") or [])
        ]

    if q:
        # Free-text search: checks if the search string exists in title, company, or job_title
        needle = q.lower()
        documents = [
            doc for doc in documents
            if needle in (doc.get("title") or "").lower()
            or needle in (doc.get("company") or "").lower()
            or needle in (doc.get("job_title") or "").lower()
        ]

    # 4. Sorting logic. Reorders the final list based on the chosen column and direction.
    reverse_sort = (sort_order or "desc").lower() == "desc"

    if sort_by == "title":
        documents = sorted(
            documents,
            key=lambda doc: (doc.get("title") or "").lower(),
            reverse=reverse_sort
        )
    elif sort_by == "status":
        documents = sorted(
            documents,
            key=lambda doc: (doc.get("status") or "").lower(),
            reverse=reverse_sort
        )
    elif sort_by == "type":
        documents = sorted(
            documents,
            key=lambda doc: (doc.get("document_type") or "").lower(),
            reverse=reverse_sort
        )
    else:
        # Default fallback: sort by the date it was last updated or created
        documents = sorted(
            documents,
            key=lambda doc: doc.get("updated_at") or doc.get("created_at") or "",
            reverse=reverse_sort
        )

    return documents
# ──────────────────────────────────────────────
# Single document retrieval
# ──────────────────────────────────────────────

@router.get("/documents/{document_id}")
def get_document(document_id: int, current_user: str = Depends(get_current_user)):
    doc = _get_owned_document(document_id, current_user)
    return serialize_document(doc)


# ──────────────────────────────────────────────
# Document Upload Workflow  (POST /documents/upload)
# ──────────────────────────────────────────────

@router.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    doc_type: str = Form(alias="type"),
    tags: Optional[str] = Form(None),
    status: Optional[str] = Form(None),
    job_id: Optional[int] = Form(None),
    version_notes: Optional[str] = Form("Initial upload"),
    current_user: str = Depends(get_current_user),
):
    title = title.strip()
    doc_type = normalize_document_type_value(doc_type)
    if not title:
        raise HTTPException(status_code=400, detail="Document title is required.")
    if not doc_type:
        raise HTTPException(status_code=400, detail="Document type is required.")

    file_bytes = await file.read()
    _validate_file(file, file_bytes)

    # Validate job ownership before linking
    linked_job_ids = []
    if job_id is not None:
        _get_owned_job(job_id, current_user, columns="id")
        linked_job_ids.append(job_id)

    # Upload file to Supabase Storage
    _, ext = os.path.splitext(file.filename or "")
    storage_path = f"{current_user}/{uuid.uuid4()}{ext}"
    try:
        config.supabase.storage.from_("documents").upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": file.content_type},
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {exc}")

    # Build version and document records
    v1 = build_version(
        title=title,
        version_number=1,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=storage_path,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        source="upload",
        notes=version_notes or "Initial upload",
    )
    record = build_document_record(
        current_user=current_user,
        title=title,
        document_type=doc_type,
        status=status or "Ready",
        tags=normalize_tags(tags),
        versions=[v1],
        linked_job_ids=linked_job_ids,
        tracked_job_id=job_id,
    )
    result = config.supabase.table("documents").insert(record).execute()
    return {"message": "Document uploaded successfully", "document": serialize_document(result.data[0])}


# ──────────────────────────────────────────────
# Document Version Persistence
# ──────────────────────────────────────────────

@router.post("/documents/{document_id}/versions")
async def upload_new_version(
    document_id: int,
    file: UploadFile = File(...),
    notes: Optional[str] = Form("Uploaded a new version"),
    status: Optional[str] = Form(None),
    current_user: str = Depends(get_current_user),
):
    doc = serialize_document(_get_owned_document(document_id, current_user))
    file_bytes = await file.read()
    _validate_file(file, file_bytes)

    _, ext = os.path.splitext(file.filename or "")
    storage_path = f"{current_user}/{document_id}/{uuid.uuid4()}{ext}"
    try:
        config.supabase.storage.from_("documents").upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": file.content_type},
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {exc}")

    next_num = (doc.get("latest_version_number") or 0) + 1
    new_version = build_version(
        title=doc.get("title") or "document",
        version_number=next_num,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=storage_path,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        source="upload",
        notes=notes or "Uploaded a new version",
    )

    payload = {
        "versions": (doc.get("versions") or []) + [new_version],
        "current_version_id": new_version["id"],
        "file_path": new_version["file_path"],
        "file_name": new_version["file_name"],
        "mime_type": new_version["mime_type"],
        "size_bytes": new_version["size_bytes"],
        "content": "",
        "updated_at": utc_now_iso(),
    }
    if status:
        payload["status"] = normalize_status(status)

    result = config.supabase.table("documents").update(payload).eq("id", document_id).execute()
    return {"message": "Version uploaded successfully", "document": serialize_document(result.data[0])}


@router.post("/documents/{document_id}/versions/text")
def save_text_version(
    document_id: int,
    payload: DocumentTextVersionRequest,
    current_user: str = Depends(get_current_user),
):
    doc = serialize_document(_get_owned_document(document_id, current_user))
    content = payload.content.strip()
    if not content:
        raise HTTPException(status_code=400, detail="Content is required.")

    next_num = (doc.get("latest_version_number") or 0) + 1
    new_version = build_version(
        title=doc.get("title") or "document",
        version_number=next_num,
        created_by=current_user,
        content=content,
        mime_type="text/plain",
        source="draft",
        notes=payload.notes or "Saved text version",
    )

    update_payload = {
        "versions": (doc.get("versions") or []) + [new_version],
        "current_version_id": new_version["id"],
        "content": content,
        "file_path": "",
        "file_name": new_version["file_name"],
        "mime_type": "text/plain",
        "size_bytes": new_version["size_bytes"],
        "updated_at": utc_now_iso(),
    }
    if payload.status:
        update_payload["status"] = normalize_status(payload.status)

    result = config.supabase.table("documents").update(update_payload).eq("id", document_id).execute()
    return {"message": "Text version saved successfully", "document": serialize_document(result.data[0])}


# ──────────────────────────────────────────────
# Metadata persistence
# ──────────────────────────────────────────────

@router.put("/documents/{document_id}/metadata")
def update_metadata(
    document_id: int,
    payload: DocumentMetadataRequest,
    current_user: str = Depends(get_current_user),
):
    _get_owned_document(document_id, current_user, columns="user_email")

    updates: dict = {"updated_at": utc_now_iso()}

    if payload.document_type is not None:
        normalized = normalize_document_type_value(payload.document_type)
        if not normalized:
            raise HTTPException(status_code=400, detail="Document type cannot be empty.")
        updates["document_type"] = normalized
        updates["doc_type"] = normalized
        updates["type"] = normalized

    if payload.status is not None:
        updates["status"] = normalize_status(payload.status)

    if payload.tags is not None:
        updates["tags"] = normalize_tags(payload.tags)

    result = config.supabase.table("documents").update(updates).eq("id", document_id).execute()
    return {"message": "Metadata updated successfully", "document": serialize_document(result.data[0])}


@router.put("/documents/{document_id}/rename")
def rename_document(
    document_id: int,
    payload: DocumentRenameRequest,
    current_user: str = Depends(get_current_user),
):
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Document title is required")

    _get_owned_document(document_id, current_user, columns="user_email")
    result = (
        config.supabase.table("documents")
        .update({"title": title, "updated_at": utc_now_iso()})
        .eq("id", document_id)
        .execute()
    )
    return {"message": "Document renamed successfully", "document": serialize_document(result.data[0])}


# ==========================================
# TASK S3-008: ARCHIVE AND RESTORE
# ==========================================

@router.post("/documents/{document_id}/archive")
def archive_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Verify that the user making the request actually owns the document
    _get_owned_document(document_id, current_user, columns="user_email")

    # 2. Prepare the update data: set the flag to True and timestamp the action
    payload = {
        "is_archived": True,
        "archived_at": utc_now_iso(),
        "updated_at": utc_now_iso(),
    }

    # 3. Tell Supabase to find the row with this specific ID and apply the payload updates
    result = (
        config.supabase.table("documents")
        .update(payload)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document archived",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/restore")
def restore_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Verify ownership before allowing restoration
    _get_owned_document(document_id, current_user, columns="user_email")

    # 2. Revert the archive fields: set flag to False and clear the archive timestamp
    payload = {
        "is_archived": False,
        "archived_at": "",
        "updated_at": utc_now_iso(),
    }

    # 3. Apply the update to the specific document ID in the database
    result = (
        config.supabase.table("documents")
        .update(payload)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document restored",
        "document": serialize_document(result.data[0]),
    }
# ==========================================
# TASK S3-007: RENAME AND DUPLICATE
# ==========================================

@router.put("/documents/{document_id}/rename")
def rename_document(
    document_id: int,
    payload: DocumentRenameRequest,
    current_user: str = Depends(get_current_user),
):
    # 1. Clean up the incoming title to ensure it isn't just empty spaces
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Document title is required")

    # 2. Verify the user owns this document
    _get_owned_document(document_id, current_user, columns="user_email")

    # 3. Update the 'title' column in the database with the new string
    result = (
        config.supabase.table("documents")
        .update({"title": title, "updated_at": utc_now_iso()})
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document renamed successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/duplicate")
def duplicate_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Fetch the original document from the database (also verifying ownership)
    original_doc = _get_owned_document(document_id, current_user)

    # 2. Use the team's custom utility function to copy the original document's
    # data while resetting things like ID, timestamps, and prepending "Copy of" to the title
    duplicate_data = build_duplicate_document(original_doc, current_user)

    # 3. Insert this newly generated copy into the database as a brand-new row
    result = config.supabase.table("documents").insert(duplicate_data).execute()

    return {
        "message": "Document duplicated successfully",
        "document": serialize_document(result.data[0]),
    }


# ──────────────────────────────────────────────
# Job linking
# ──────────────────────────────────────────────

@router.post("/documents/{document_id}/link")
def link_to_job(
    document_id: int,
    payload: DocumentJobLinkRequest,
    current_user: str = Depends(get_current_user),
):
    doc = serialize_document(_get_owned_document(document_id, current_user))
    job = _get_owned_job(payload.job_id, current_user, columns="id, title, company")

    linked = list(doc.get("linked_job_ids") or [])
    if payload.job_id not in linked:
        linked.append(payload.job_id)

    updates = {
        "linked_job_ids": linked,
        "tracked_job_id": linked[0] if linked else None,
        "job_id": linked[0] if linked else None,
        "updated_at": utc_now_iso(),
    }
    if not doc.get("job_title"):
        updates["job_title"] = job.get("title") or ""
    if not doc.get("company"):
        updates["company"] = job.get("company") or ""

    result = config.supabase.table("documents").update(updates).eq("id", document_id).execute()
    return {"message": "Document linked to job", "document": serialize_document(result.data[0])}


@router.post("/documents/{document_id}/unlink")
def unlink_from_job(
    document_id: int,
    payload: DocumentJobLinkRequest,
    current_user: str = Depends(get_current_user),
):
    doc = serialize_document(_get_owned_document(document_id, current_user))
    _get_owned_job(payload.job_id, current_user, columns="id")

    linked = [jid for jid in (doc.get("linked_job_ids") or []) if jid != payload.job_id]
    result = (
        config.supabase.table("documents")
        .update({
            "linked_job_ids": linked,
            "tracked_job_id": linked[0] if linked else None,
            "job_id": linked[0] if linked else None,
            "updated_at": utc_now_iso(),
        })
        .eq("id", document_id)
        .execute()
    )
    return {"message": "Document unlinked from job", "document": serialize_document(result.data[0])}


# ==========================================
# TASK S3-005: DOWNLOAD / EXPORT
# ==========================================

@router.get("/documents/{document_id}/download")
def download_document(
    document_id: int,
    version_id: Optional[str] = Query(None),
    current_user: str = Depends(get_current_user),
):
    # 1. Verify ownership
    doc_record = _get_owned_document(document_id, current_user)
    serialized = serialize_document(doc_record)

    # 2. Extract the specific version the user is requesting (or default to current version)
    if version_id:
        version = next(
            (v for v in serialized.get("versions", []) if v.get("id") == version_id),
            None,
        )
        if not version:
            raise HTTPException(status_code=404, detail="Document version not found")
    else:
        version = serialized.get("current_version")
        if not version:
            raise HTTPException(status_code=404, detail="No version found for this document")

    # 3. Path A: If the document has a binary file attached (like PDF/DOCX)
    if version.get("file_path"):
        try:
            # Ask Supabase Storage to create a temporary link that expires in 60 seconds
            # This is vastly more secure and efficient than streaming the file through Python
            response = config.supabase.storage.from_("documents").create_signed_url(
                version["file_path"],
                60,
                {"download": True},
            )
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to generate download link: {str(exc)}",
            )

        signed_url = response.get("signedURL")
        if not signed_url:
            raise HTTPException(status_code=500, detail="Failed to generate download link")

        return {
            "download_url": signed_url,
            "file_name": version.get("file_name") or "document",
            "version_id": version.get("id"),
        }

    # 4. Path B: If the document is purely text stored in the database
    if version.get("content"):
        mime_type = version.get("mime_type") or "text/plain"
        # Encode the text string into a URL format
        encoded_content = quote(version["content"])
        # Return a Data URI. The browser will instantly convert
        # this string into a downloadable text file.
        return {
            "download_url": f"data:{mime_type};charset=utf-8,{encoded_content}",
            "file_name": version.get("file_name") or "document.txt",
            "version_id": version.get("id"),
        }

    raise HTTPException(status_code=404, detail="No file found for this document version")
