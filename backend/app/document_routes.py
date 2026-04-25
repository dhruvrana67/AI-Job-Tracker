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
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _require_owned_document(document_id: int, current_user: str, *, columns: str = "*") -> dict:
    return require_owned_record(
        "documents",
        id_value=document_id,
        current_user=current_user,
        resource_name="Document",
        columns=columns,
    )


def _require_owned_job(job_id: int, current_user: str, *, columns: str = "*") -> dict:
    required_columns = columns
    if columns != "*" and "user_email" not in columns:
        required_columns = f"{columns}, user_email"

    return require_owned_record(
        "jobs",
        id_value=job_id,
        current_user=current_user,
        resource_name="Job",
        columns=required_columns,
    )


def _validate_upload(file: UploadFile, file_bytes: bytes) -> None:
    _, file_ext = os.path.splitext(file.filename or "")
    if file_ext.lower() not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid file type. Only PDF, DOCX, and TXT are allowed.",
        )
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Document is too large. Keep uploads under 5 MB.",
        )


def _version_for_download(document: dict, version_id: Optional[str]) -> dict:
    serialized = serialize_document(document)
    if version_id:
        for version in serialized.get("versions", []):
            if version.get("id") == version_id:
                return version
        raise HTTPException(status_code=404, detail="Document version not found")

    if serialized.get("current_version"):
        return serialized["current_version"]

    raise HTTPException(status_code=404, detail="No version found for this document")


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


@router.get("/documents/{document_id}")
def get_document(document_id: int, current_user: str = Depends(get_current_user)):
    document = _require_owned_document(document_id, current_user)
    return serialize_document(document)


# ==========================================
# TASK S3-008: ARCHIVE AND RESTORE
# ==========================================

@router.post("/documents/{document_id}/archive")
def archive_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Verify that the user making the request actually owns the document
    _require_owned_document(document_id, current_user, columns="user_email")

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
    _require_owned_document(document_id, current_user, columns="user_email")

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
    _require_owned_document(document_id, current_user, columns="user_email")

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


@router.put("/documents/{document_id}/metadata")
def update_document_metadata(
    document_id: int,
    payload: DocumentMetadataRequest,
    current_user: str = Depends(get_current_user),
):
    _require_owned_document(document_id, current_user, columns="user_email")

    updates = {"updated_at": utc_now_iso()}
    if payload.document_type is not None:
        normalized_type = normalize_document_type_value(payload.document_type)
        if not normalized_type:
            raise HTTPException(status_code=400, detail="Document type is required")
        updates["document_type"] = normalized_type
        updates["type"] = normalized_type
        updates["doc_type"] = normalized_type

    if payload.status is not None:
        updates["status"] = normalize_status(payload.status)

    if payload.tags is not None:
        updates["tags"] = normalize_tags(payload.tags)

    result = (
        config.supabase.table("documents")
        .update(updates)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document metadata updated successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/duplicate")
def duplicate_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Fetch the original document from the database (also verifying ownership)
    original_doc = _require_owned_document(document_id, current_user)

    # 2. Use the team's custom utility function to copy the original document's
    # data while resetting things like ID, timestamps, and prepending "Copy of" to the title
    duplicate_data = build_duplicate_document(original_doc, current_user)

    # 3. Insert this newly generated copy into the database as a brand-new row
    result = config.supabase.table("documents").insert(duplicate_data).execute()

    return {
        "message": "Document duplicated successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/link")
def link_document_to_job(
    document_id: int,
    payload: DocumentJobLinkRequest,
    current_user: str = Depends(get_current_user),
):
    document = serialize_document(_require_owned_document(document_id, current_user))
    linked_job = _require_owned_job(
        payload.job_id,
        current_user,
        columns="id, title, company",
    )

    linked_job_ids = list(document.get("linked_job_ids") or [])
    if payload.job_id not in linked_job_ids:
        linked_job_ids.append(payload.job_id)

    updates = {
        "linked_job_ids": linked_job_ids,
        "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
        "job_id": linked_job_ids[0] if linked_job_ids else None,
        "updated_at": utc_now_iso(),
    }
    if not document.get("job_title"):
        updates["job_title"] = linked_job.get("title") or ""
    if not document.get("company"):
        updates["company"] = linked_job.get("company") or ""

    result = (
        config.supabase.table("documents")
        .update(updates)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document linked to job successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/unlink")
def unlink_document_from_job(
    document_id: int,
    payload: DocumentJobLinkRequest,
    current_user: str = Depends(get_current_user),
):
    document = serialize_document(_require_owned_document(document_id, current_user))
    _require_owned_job(payload.job_id, current_user, columns="id")

    linked_job_ids = [
        job_id for job_id in (document.get("linked_job_ids") or [])
        if job_id != payload.job_id
    ]
    result = (
        config.supabase.table("documents")
        .update(
            {
                "linked_job_ids": linked_job_ids,
                "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
                "job_id": linked_job_ids[0] if linked_job_ids else None,
                "updated_at": utc_now_iso(),
            }
        )
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document unlinked from job successfully",
        "document": serialize_document(result.data[0]),
    }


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
            reverse=reverse_sort,
        )
    elif sort_by == "status":
        documents = sorted(
            documents,
            key=lambda doc: (doc.get("status") or "").lower(),
            reverse=reverse_sort,
        )
    elif sort_by == "type":
        documents = sorted(
            documents,
            key=lambda doc: (doc.get("document_type") or "").lower(),
            reverse=reverse_sort,
        )
    else:
        # Default fallback: sort by the date it was last updated or created
        documents = sorted(
            documents,
            key=lambda doc: doc.get("updated_at") or doc.get("created_at") or "",
            reverse=reverse_sort,
        )

    # Return the fully filtered and sorted list to the React frontend
    return documents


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
    cleaned_title = title.strip()
    normalized_doc_type = normalize_document_type_value(doc_type)
    if not cleaned_title:
        raise HTTPException(status_code=400, detail="Document title is required")
    if not normalized_doc_type:
        raise HTTPException(status_code=400, detail="Document type is required")

    file_bytes = await file.read()
    _validate_upload(file, file_bytes)

    linked_job_ids = []
    if job_id is not None:
        _require_owned_job(job_id, current_user, columns="id")
        linked_job_ids.append(job_id)

    _, file_ext = os.path.splitext(file.filename or "")
    unique_filename = f"{current_user}/{uuid.uuid4()}{file_ext}"

    try:
        config.supabase.storage.from_("documents").upload(
            path=unique_filename,
            file=file_bytes,
            file_options={"content-type": file.content_type},
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(exc)}")

    first_version = build_version(
        title=cleaned_title,
        version_number=1,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=unique_filename,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        source="upload",
        notes=version_notes or "Initial upload",
    )
    document = build_document_record(
        current_user=current_user,
        title=cleaned_title,
        document_type=normalized_doc_type,
        status=status or "Ready",
        tags=normalize_tags(tags),
        versions=[first_version],
        linked_job_ids=linked_job_ids,
        tracked_job_id=job_id,
    )
    result = config.supabase.table("documents").insert(document).execute()

    return {
        "message": "Document uploaded successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/versions")
async def upload_document_version(
    document_id: int,
    file: UploadFile = File(...),
    status: Optional[str] = Form(None),
    notes: Optional[str] = Form("Uploaded a new version"),
    current_user: str = Depends(get_current_user),
):
    document = serialize_document(_require_owned_document(document_id, current_user))
    file_bytes = await file.read()
    _validate_upload(file, file_bytes)

    _, file_ext = os.path.splitext(file.filename or "")
    unique_filename = f"{current_user}/{document_id}/{uuid.uuid4()}{file_ext}"

    try:
        config.supabase.storage.from_("documents").upload(
            path=unique_filename,
            file=file_bytes,
            file_options={"content-type": file.content_type},
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(exc)}")

    next_version = build_version(
        title=document.get("title") or "document",
        version_number=(document.get("latest_version_number") or 0) + 1,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=unique_filename,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        source="upload",
        notes=notes or "Uploaded a new version",
    )

    payload = {
        "versions": (document.get("versions") or []) + [next_version],
        "current_version_id": next_version["id"],
        "file_path": next_version["file_path"],
        "file_name": next_version["file_name"],
        "mime_type": next_version["mime_type"],
        "size_bytes": next_version["size_bytes"],
        "content": "",
        "updated_at": utc_now_iso(),
    }
    if status is not None:
        payload["status"] = normalize_status(status)

    result = (
        config.supabase.table("documents")
        .update(payload)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document version uploaded successfully",
        "document": serialize_document(result.data[0]),
    }


@router.post("/documents/{document_id}/versions/text")
def create_text_document_version(
    document_id: int,
    payload: DocumentTextVersionRequest,
    current_user: str = Depends(get_current_user),
):
    document = serialize_document(_require_owned_document(document_id, current_user))
    content = payload.content.strip()
    if not content:
        raise HTTPException(status_code=400, detail="Version content is required")

    next_version = build_version(
        title=document.get("title") or "document",
        version_number=(document.get("latest_version_number") or 0) + 1,
        created_by=current_user,
        content=content,
        mime_type="text/plain",
        source="draft",
        notes=payload.notes or "Saved a text version",
    )

    update_payload = {
        "versions": (document.get("versions") or []) + [next_version],
        "current_version_id": next_version["id"],
        "content": next_version["content"],
        "file_path": "",
        "file_name": next_version["file_name"],
        "mime_type": next_version["mime_type"],
        "size_bytes": next_version["size_bytes"],
        "updated_at": utc_now_iso(),
    }
    if payload.status is not None:
        update_payload["status"] = normalize_status(payload.status)

    result = (
        config.supabase.table("documents")
        .update(update_payload)
        .eq("id", document_id)
        .execute()
    )

    return {
        "message": "Document version saved successfully",
        "document": serialize_document(result.data[0]),
    }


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
    document = _require_owned_document(document_id, current_user)

    # 2. Extract the specific version the user is requesting (or default to current version)
    version = _version_for_download(document, version_id)

    # 3. Path A: If the document has a binary file attached (like PDF/DOCX)
    if version.get("file_path"):
        try:
            # Ask Supabase Storage to create a temporary link that expires in 60 seconds
            # This is vastly more secure and efficient than streaming the file through Python
            response = config.supabase.storage.from_("documents").create_signed_url(
                version["file_path"],
                60,
                download=True,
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

    # 4. Path B: If the document is purely text stored in the database (no attached file)
    if version.get("content"):
        mime_type = version.get("mime_type") or "text/plain"
        # Encode the text string into a URL format
        encoded_content = quote(version["content"])
        # Return a Data URI. The browser will instantly convert this string into a downloadable
        # text file.
        return {
            "download_url": f"data:{mime_type};charset=utf-8,{encoded_content}",
            "file_name": version.get("file_name") or "document.txt",
            "version_id": version.get("id"),
        }

    raise HTTPException(status_code=404, detail="No file found for this document version")
