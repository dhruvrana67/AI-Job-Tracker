import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


DEFAULT_STATUS = "Draft"
VALID_STATUSES = {"Draft", "Ready", "Submitted", "Reference"}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ──────────────────────────────────────────────
# Metadata normalization
# ──────────────────────────────────────────────

def normalize_document_type_value(value: Any) -> str:
    """Convert any type input to a lowercase snake_case string."""
    return str(value or "").strip().lower().replace(" ", "_").replace("-", "_")


def normalize_status(value: Any) -> str:
    """Return a valid status string, defaulting to Draft."""
    candidate = str(value or "").strip()
    for valid in VALID_STATUSES:
        if candidate.lower() == valid.lower():
            return valid
    return DEFAULT_STATUS


def normalize_tags(value: Any) -> List[str]:
    """Accept a list or comma-separated string and return a clean list of tags."""
    if isinstance(value, list):
        return [str(t).strip() for t in value if str(t).strip()]
    if isinstance(value, str):
        return [t.strip() for t in value.split(",") if t.strip()]
    return []


def normalize_linked_job_ids(document: Dict[str, Any]) -> List[int]:
    """Collect and deduplicate job IDs from all possible fields on a document."""
    seen: List[int] = []

    raw = document.get("linked_job_ids")
    candidates = raw if isinstance(raw, list) else ([raw] if raw not in (None, "") else [])

    for field in ("tracked_job_id", "job_id"):
        val = document.get(field)
        if val not in (None, ""):
            candidates.append(val)

    for val in candidates:
        try:
            jid = int(val)
        except (TypeError, ValueError):
            continue
        if jid not in seen:
            seen.append(jid)

    return seen


# ──────────────────────────────────────────────
# Version model
# ──────────────────────────────────────────────

def build_version(
    *,
    title: str,
    version_number: int,
    created_by: str,
    file_name: str = "",
    file_path: str = "",
    mime_type: str = "",
    size_bytes: int = 0,
    content: str = "",
    source: str = "upload",
    notes: str = "",
    created_at: Optional[str] = None,
    version_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Build a version object for storage inside the versions JSONB array."""
    now = created_at or utc_now_iso()

    # Auto-generate a file name when one wasn't provided
    if not file_name:
        slug = title.lower().replace(" ", "-")
        ext = ".txt" if (content and not file_path) else ""
        file_name = f"{slug}-v{version_number}{ext}"

    return {
        "id": version_id or str(uuid.uuid4()),
        "version_number": version_number,
        "label": f"v{version_number}",
        "file_name": file_name,
        "file_path": file_path,
        "mime_type": mime_type or ("text/plain" if content else ""),
        "size_bytes": size_bytes or len((content or "").encode()),
        "content": content,
        "source": source,
        "notes": notes.strip(),
        "created_at": now,
        "created_by": created_by,
    }


def _normalize_versions(document: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Ensure every version entry has all required fields.
    Falls back to building a synthetic v1 from top-level file fields
    when no versions array exists (legacy documents).
    """
    raw = document.get("versions") or []
    result: List[Dict[str, Any]] = []

    if isinstance(raw, list):
        for idx, v in enumerate(raw, start=1):
            if not isinstance(v, dict):
                continue
            entry = dict(v)
            entry["id"] = entry.get("id") or str(uuid.uuid4())
            entry["version_number"] = int(entry.get("version_number") or idx)
            entry["label"] = entry.get("label") or f"v{entry['version_number']}"
            entry["file_name"] = entry.get("file_name") or ""
            entry["file_path"] = entry.get("file_path") or ""
            entry["mime_type"] = entry.get("mime_type") or ""
            entry["size_bytes"] = int(entry.get("size_bytes") or 0)
            entry["content"] = entry.get("content") or ""
            entry["source"] = entry.get("source") or "upload"
            entry["notes"] = (entry.get("notes") or "").strip()

            # Formatted to prevent line length from exceeding 100 characters
            entry["created_at"] = (
                entry.get("created_at") or document.get("created_at") or utc_now_iso()
            )

            entry["created_by"] = entry.get("created_by") or document.get("user_email") or ""

            if not entry["file_name"]:
                slug = (document.get("title") or "document").lower().replace(" ", "-")
                ext = ".txt" if entry["content"] else ""
                entry["file_name"] = f"{slug}-v{entry['version_number']}{ext}"

            result.append(entry)

    # Legacy document with no versions array — synthesize one from top-level fields
    if not result and (document.get("file_path") or document.get("content")):
        result.append(
            build_version(
                title=document.get("title") or "document",
                version_number=1,
                created_by=document.get("user_email") or "",
                file_name=document.get("file_name") or "",
                file_path=document.get("file_path") or "",
                mime_type=document.get("mime_type") or "",
                size_bytes=document.get("size_bytes") or 0,
                content=document.get("content") or "",
                source="legacy",
                created_at=document.get("created_at"),
                version_id=document.get("current_version_id") or None,
            )
        )

    result.sort(key=lambda v: (int(v.get("version_number") or 0), v.get("created_at") or ""))
    return result


def get_current_version(document: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Return the active version, falling back to the latest."""
    versions = _normalize_versions(document)
    target_id = document.get("current_version_id")
    if target_id:
        for v in versions:
            if v.get("id") == target_id:
                return v
    return versions[-1] if versions else None


# ──────────────────────────────────────────────
# Document serialization
# ──────────────────────────────────────────────

def serialize_document(document: Dict[str, Any]) -> Dict[str, Any]:
    """
    Transform a raw database row into the full API response shape.
    Normalizes all fields and computes derived properties.
    """
    doc = dict(document)

    doc_type = normalize_document_type_value(
        doc.get("document_type") or doc.get("doc_type") or doc.get("type")
    )
    versions = _normalize_versions(doc)
    current = get_current_version({**doc, "versions": versions}) or {}
    linked_job_ids = normalize_linked_job_ids(doc)

    return {
        # Identity
        "id": doc.get("id"),
        "user_email": doc.get("user_email", ""),
        # Metadata
        "title": doc.get("title", ""),
        "document_type": doc_type,
        "doc_type": doc_type,
        "type": doc_type,
        "status": normalize_status(doc.get("status")),
        "tags": normalize_tags(doc.get("tags")),
        # Archive state
        "is_archived": bool(doc.get("is_archived")),
        "archived_at": doc.get("archived_at") or "",
        "library_visibility": "archived" if doc.get("is_archived") else "active",
        "is_visible_in_library": not bool(doc.get("is_archived")),
        # Job linking
        "linked_job_ids": linked_job_ids,
        "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
        "job_id": linked_job_ids[0] if linked_job_ids else None,
        "job_title": doc.get("job_title", ""),
        "company": doc.get("company", ""),
        "location": doc.get("location", ""),
        "description": doc.get("description", ""),
        "requirements": doc.get("requirements", ""),
        "additional_context": doc.get("additional_context", ""),
        # Versions
        "versions": versions,
        "current_version_id": current.get("id") or "",
        "current_version": current,
        "version_count": len(versions),
        "latest_version_number": versions[-1]["version_number"] if versions else 0,
        "has_downloadable_version": bool(current.get("file_path") or current.get("content")),
        # Current file fields (mirrored from active version for convenience)
        "file_path": current.get("file_path") or doc.get("file_path", ""),
        "file_name": current.get("file_name") or doc.get("file_name", ""),
        "mime_type": current.get("mime_type") or doc.get("mime_type", ""),
        "size_bytes": current.get("size_bytes") or doc.get("size_bytes", 0),
        "content": current.get("content") or doc.get("content", ""),
        # Timestamps
        "created_at": doc.get("created_at", ""),
        "updated_at": doc.get("updated_at", ""),
    }


# ──────────────────────────────────────────────
# Document record builders
# ──────────────────────────────────────────────

def build_document_record(
    *,
    current_user: str,
    title: str,
    document_type: str,
    status: str = DEFAULT_STATUS,
    tags: Optional[List[str]] = None,
    versions: Optional[List[Dict[str, Any]]] = None,
    linked_job_ids: Optional[List[int]] = None,
    tracked_job_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Build a new document dict ready to be inserted into the database."""
    now = utc_now_iso()
    versions = versions or []
    tags = tags or []
    linked_job_ids = linked_job_ids or []
    if tracked_job_id and tracked_job_id not in linked_job_ids:
        linked_job_ids.insert(0, tracked_job_id)

    first_version = versions[0] if versions else {}

    return {
        "user_email": current_user,
        "title": title.strip(),
        "document_type": normalize_document_type_value(document_type),
        "doc_type": normalize_document_type_value(document_type),
        "type": normalize_document_type_value(document_type),
        "status": normalize_status(status),
        "tags": normalize_tags(tags),
        "is_archived": False,
        "archived_at": "",
        "linked_job_ids": linked_job_ids,
        "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
        "job_id": linked_job_ids[0] if linked_job_ids else None,
        "versions": versions,
        "current_version_id": first_version.get("id", ""),
        "file_path": first_version.get("file_path", ""),
        "file_name": first_version.get("file_name", ""),
        "mime_type": first_version.get("mime_type", ""),
        "size_bytes": first_version.get("size_bytes", 0),
        "content": first_version.get("content", ""),
        "job_title": "",
        "company": "",
        "location": "",
        "description": "",
        "requirements": "",
        "additional_context": "",
        "created_at": now,
        "updated_at": now,
    }


def build_duplicate_document(original: Dict[str, Any], current_user: str) -> Dict[str, Any]:
    """Create a copy of a document with a new v1, resetting job links and archive state."""
    source = serialize_document(original)
    current_ver = source.get("current_version") or {}

    dup_version = build_version(
        title=f"Copy of {source.get('title') or 'Untitled'}",
        version_number=1,
        created_by=current_user,
        file_name=current_ver.get("file_name", ""),
        file_path=current_ver.get("file_path", ""),
        mime_type=current_ver.get("mime_type", ""),
        size_bytes=current_ver.get("size_bytes", 0),
        content=current_ver.get("content", ""),
        source="duplicate",
        notes="Duplicated from existing document",
    )

    record = build_document_record(
        current_user=current_user,
        title=f"Copy of {source.get('title') or 'Untitled'}",
        document_type=source.get("document_type") or "",
        status=DEFAULT_STATUS,
        tags=source.get("tags") or [],
        versions=[dup_version],
        linked_job_ids=source.get("linked_job_ids") or [],
        tracked_job_id=source.get("tracked_job_id"),
    )

    # Formatted to prevent line length from exceeding 100 characters
    fields_to_copy = (
        "job_title", "company", "location",
        "description", "requirements", "additional_context"
    )
    for field in fields_to_copy:
        record[field] = source.get(field) or ""

    return record
