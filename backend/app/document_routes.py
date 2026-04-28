import os
import uuid
import xml.etree.ElementTree as ET
import zipfile
from io import BytesIO
from typing import Optional
from urllib.parse import quote

import httpx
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


def _execute_with_transient_retry(request_builder, attempts: int = 3):
    """Retry transient Supabase transport failures before surfacing an error."""
    last_exc = None
    for _ in range(attempts):
        try:
            return request_builder.execute()
        except httpx.RemoteProtocolError as exc:
            last_exc = exc
            continue
    if last_exc is not None:
        raise HTTPException(
            status_code=503,
            detail="Temporary connection issue talking to Supabase. Please retry.",
        ) from last_exc
    raise HTTPException(status_code=500, detail="Unexpected database transport failure.")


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


def _extract_text_by_filename(filename: str, data: bytes) -> str:
    _, ext = os.path.splitext(filename or "")
    ext = ext.lower()
    if ext == ".pdf":
        return _extract_pdf_text(data)
    if ext == ".docx":
        return _extract_docx_text(data)
    if ext == ".txt":
        return _decode_text_file(data)
    return ""


def _extract_text_preview(file: UploadFile, data: bytes) -> str:
    return _extract_text_by_filename(file.filename or "", data)


def _decode_text_file(data: bytes) -> str:
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            return data.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    return ""


def _extract_pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""

    try:
        reader = PdfReader(BytesIO(data))
        pages = [(page.extract_text() or "").strip() for page in reader.pages]
    except Exception:
        return ""

    return "\n\n".join(page for page in pages if page).strip()


def _extract_docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(BytesIO(data)) as docx:
            document_xml = docx.read("word/document.xml")
    except (KeyError, zipfile.BadZipFile):
        return ""

    try:
        root = ET.fromstring(document_xml)
    except ET.ParseError:
        return ""

    namespace = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    paragraphs = []
    for paragraph in root.findall(".//w:p", namespace):
        text_parts = [
            node.text
            for node in paragraph.findall(".//w:t", namespace)
            if node.text
        ]
        text = "".join(text_parts).strip()
        if text:
            paragraphs.append(text)

    return "\n\n".join(paragraphs).strip()


def _storage_download_bytes(path: str) -> bytes:
    response = config.supabase.storage.from_("documents").download(path)
    if isinstance(response, bytes):
        return response
    if isinstance(response, bytearray):
        return bytes(response)
    if hasattr(response, "content"):
        return response.content
    if isinstance(response, dict):
        data = response.get("data") or response.get("file") or response.get("content")
        if isinstance(data, bytes):
            return data
        if isinstance(data, bytearray):
            return bytes(data)
    return b""


def _find_version(serialized: dict, version_id: Optional[str]) -> dict:
    if version_id:
        version = next(
            (v for v in serialized.get("versions", []) if v.get("id") == version_id),
            None,
        )
        if not version:
            raise HTTPException(status_code=404, detail="Version not found.")
        return version

    version = serialized.get("current_version")
    if not version:
        raise HTTPException(status_code=404, detail="No version available for this document.")
    return version


# ──────────────────────────────────────────────
# Document Library List View  (GET /documents)
# ──────────────────────────────────────────────

@router.get("/documents")
def list_documents(
    q: Optional[str] = Query(None),
    doc_type: Optional[str] = Query(None, alias="type"),
    status: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    job_id: Optional[int] = Query(None),
    archived_only: bool = Query(False),
    include_archived: bool = Query(False),
    sort_by: Optional[str] = Query("updated_at"),
    sort_order: Optional[str] = Query("desc"),
    current_user: str = Depends(get_current_user),
):
    query = (
        config.supabase.table("documents")
        .select("*")
        .eq("user_email", current_user)
    )
    rows = _execute_with_transient_retry(query)
    documents = [serialize_document(row) for row in (rows.data or [])]

    # Archive visibility filter
    if archived_only:
        documents = [d for d in documents if d.get("is_archived")]
    elif not include_archived:
        documents = [d for d in documents if not d.get("is_archived")]

    # Type filter
    if doc_type:
        target = normalize_document_type_value(doc_type)
        documents = [d for d in documents if d.get("document_type") == target]

    # Status filter
    if status:
        documents = [d for d in documents if d.get("status") == status]

    # Tag filter
    if tag:
        needle = tag.lower()
        documents = [
            d for d in documents
            if needle in [t.lower() for t in (d.get("tags") or [])]
        ]

    # Job filter
    if job_id is not None:
        documents = [d for d in documents if job_id in (d.get("linked_job_ids") or [])]

    # Full-text search across title, company, and job_title
    if q:
        needle = q.lower()
        documents = [
            d for d in documents
            if needle in (d.get("title") or "").lower()
            or needle in (d.get("company") or "").lower()
            or needle in (d.get("job_title") or "").lower()
        ]

    # Sorting
    descending = (sort_order or "desc").lower() == "desc"
    if sort_by == "title":
        documents.sort(key=lambda d: (d.get("title") or "").lower(), reverse=descending)
    elif sort_by == "status":
        documents.sort(key=lambda d: (d.get("status") or "").lower(), reverse=descending)
    elif sort_by == "type":
        documents.sort(key=lambda d: (d.get("document_type") or "").lower(), reverse=descending)
    else:
        documents.sort(
            key=lambda d: d.get("updated_at") or d.get("created_at") or "",
            reverse=descending,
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
    preview_text = _extract_text_preview(file, file_bytes)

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
        raise HTTPException(
            status_code=500,
            detail=(
                "Storage upload failed. If Supabase reports a row-level security error, "
                "set SUPABASE_SERVICE_ROLE_KEY in the backend environment. "
                f"Original error: {exc}"
            ),
        )

    # Build version and document records
    v1 = build_version(
        title=title,
        version_number=1,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=storage_path,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        content=preview_text,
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
    return {
        "message": "Document uploaded successfully",
        "document": serialize_document(result.data[0]),
    }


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
    preview_text = _extract_text_preview(file, file_bytes)

    _, ext = os.path.splitext(file.filename or "")
    storage_path = f"{current_user}/{document_id}/{uuid.uuid4()}{ext}"
    try:
        config.supabase.storage.from_("documents").upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": file.content_type},
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=(
                "Storage upload failed. If Supabase reports a row-level security error, "
                "set SUPABASE_SERVICE_ROLE_KEY in the backend environment. "
                f"Original error: {exc}"
            ),
        )

    next_num = (doc.get("latest_version_number") or 0) + 1
    new_version = build_version(
        title=doc.get("title") or "document",
        version_number=next_num,
        created_by=current_user,
        file_name=file.filename or "",
        file_path=storage_path,
        mime_type=file.content_type or "",
        size_bytes=len(file_bytes),
        content=preview_text,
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
        "content": preview_text,
        "updated_at": utc_now_iso(),
    }
    if status:
        payload["status"] = normalize_status(status)

    result = (
        config.supabase.table("documents").update(payload).eq("id", document_id).execute()
    )
    return {
        "message": "Version uploaded successfully",
        "document": serialize_document(result.data[0]),
    }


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

    result = (
        config.supabase.table("documents").update(update_payload).eq("id", document_id).execute()
    )
    return {
        "message": "Text version saved successfully",
        "document": serialize_document(result.data[0]),
    }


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

    result = (
        config.supabase.table("documents").update(updates).eq("id", document_id).execute()
    )
    return {
        "message": "Metadata updated successfully",
        "document": serialize_document(result.data[0]),
    }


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
    return {
        "message": "Document renamed successfully",
        "document": serialize_document(result.data[0]),
    }


# ──────────────────────────────────────────────
# Archive / Restore
# ──────────────────────────────────────────────

@router.post("/documents/{document_id}/archive")
def archive_document(document_id: int, current_user: str = Depends(get_current_user)):
    _get_owned_document(document_id, current_user, columns="user_email")
    result = (
        config.supabase.table("documents")
        .update({"is_archived": True, "archived_at": utc_now_iso(), "updated_at": utc_now_iso()})
        .eq("id", document_id)
        .execute()
    )
    return {"message": "Document archived", "document": serialize_document(result.data[0])}


@router.post("/documents/{document_id}/restore")
def restore_document(document_id: int, current_user: str = Depends(get_current_user)):
    _get_owned_document(document_id, current_user, columns="user_email")
    result = (
        config.supabase.table("documents")
        .update({"is_archived": False, "archived_at": "", "updated_at": utc_now_iso()})
        .eq("id", document_id)
        .execute()
    )
    return {"message": "Document restored", "document": serialize_document(result.data[0])}


# ──────────────────────────────────────────────
# Duplicate
# ──────────────────────────────────────────────

@router.post("/documents/{document_id}/duplicate")
def duplicate_document(document_id: int, current_user: str = Depends(get_current_user)):
    original = _get_owned_document(document_id, current_user)
    dup_record = build_duplicate_document(original, current_user)
    result = config.supabase.table("documents").insert(dup_record).execute()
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


# ──────────────────────────────────────────────
# Download / Export
# ──────────────────────────────────────────────

@router.get("/documents/{document_id}/preview")
def preview_document(
    document_id: int,
    version_id: Optional[str] = Query(None),
    current_user: str = Depends(get_current_user),
):
    doc = _get_owned_document(document_id, current_user)
    serialized = serialize_document(doc)
    version = _find_version(serialized, version_id)

    if version.get("content"):
        return {
            "content": version["content"],
            "preview_url": "",
            "file_name": version.get("file_name") or "document",
            "version_id": version.get("id"),
        }

    if not version.get("file_path"):
        raise HTTPException(status_code=404, detail="No preview content found for this version.")

    try:
        file_bytes = _storage_download_bytes(version["file_path"])
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not load document file: {exc}")

    content = _extract_text_by_filename(version.get("file_name") or "", file_bytes)
    if not content:
        try:
            response = config.supabase.storage.from_("documents").create_signed_url(
                version["file_path"], 60, options={"download": False}
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Could not generate preview link: {exc}")

        signed_url = response.get("signedURL")
        if not signed_url:
            raise HTTPException(status_code=500, detail="Failed to generate preview link.")

        return {
            "content": "",
            "preview_url": signed_url,
            "file_name": version.get("file_name") or "document",
            "version_id": version.get("id"),
        }

    versions = serialized.get("versions") or []
    updated_versions = []
    for item in versions:
        next_item = dict(item)
        if next_item.get("id") == version.get("id"):
            next_item["content"] = content
        updated_versions.append(next_item)

    updates = {"versions": updated_versions, "updated_at": utc_now_iso()}
    if serialized.get("current_version_id") == version.get("id"):
        updates["content"] = content

    config.supabase.table("documents").update(updates).eq("id", document_id).execute()
    return {
        "content": content,
        "preview_url": "",
        "file_name": version.get("file_name") or "document",
        "version_id": version.get("id"),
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
            # Grab the actual human-readable file name from the database version
            actual_file_name = version.get("file_name") or "document.pdf"

            # Pass the actual_file_name instead of True so the browser downloads it correctly
            response = config.supabase.storage.from_("documents").create_signed_url(
                version["file_path"],
                60,
                {"download": actual_file_name},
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

        encoded_content = quote(version["content"])

        return {
            "download_url": f"data:{mime_type};charset=utf-8,{encoded_content}",
            "file_name": version.get("file_name") or "document.txt",
            "version_id": version.get("id"),
        }

    raise HTTPException(status_code=404, detail="No file found for this document version")
