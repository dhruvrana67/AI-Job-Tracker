import os
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


DEFAULT_DOCUMENT_STATUS = "Draft"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", (value or "").strip().lower())
    cleaned = cleaned.strip("-")
    return cleaned or "document"


def normalize_document_type_value(value: Any) -> str:
    return str(value or "").strip().lower().replace(" ", "_")


def normalized_document_type(document: Dict[str, Any]) -> str:
    return normalize_document_type_value(
        document.get("document_type")
        or document.get("doc_type")
        or document.get("type")
    )


def normalize_status(value: Any) -> str:
    status = str(value or DEFAULT_DOCUMENT_STATUS).strip()
    return status or DEFAULT_DOCUMENT_STATUS


def normalize_tags(value: Any) -> List[str]:
    if isinstance(value, list):
        return [str(tag).strip() for tag in value if str(tag).strip()]
    if isinstance(value, str):
        return [tag.strip() for tag in value.split(",") if tag.strip()]
    return []


def normalize_linked_job_ids(document: Dict[str, Any]) -> List[int]:
    raw_values: List[Any] = []
    raw_links = document.get("linked_job_ids")

    if isinstance(raw_links, list):
        raw_values.extend(raw_links)
    elif raw_links not in (None, ""):
        raw_values.append(raw_links)

    for field_name in ("tracked_job_id", "job_id"):
        value = document.get(field_name)
        if value not in (None, ""):
            raw_values.append(value)

    linked_job_ids: List[int] = []
    for value in raw_values:
        try:
            job_id = int(value)
        except (TypeError, ValueError):
            continue
        if job_id not in linked_job_ids:
            linked_job_ids.append(job_id)

    return linked_job_ids


def build_version(
    *,
    title: str,
    version_number: int,
    created_by: str,
    content: str = "",
    file_name: str = "",
    file_path: str = "",
    mime_type: str = "",
    size_bytes: int = 0,
    source: str = "manual",
    notes: str = "",
    created_at: Optional[str] = None,
    version_id: Optional[str] = None,
) -> Dict[str, Any]:
    timestamp = created_at or utc_now_iso()
    suffix = os.path.splitext(file_name or file_path or "")[1]
    if not file_name:
        generated_name = f"{_slugify(title)}-v{version_number}"
        if content and not suffix:
            suffix = ".txt"
        file_name = f"{generated_name}{suffix}"

    return {
        "id": version_id or str(uuid.uuid4()),
        "version_number": version_number,
        "label": f"v{version_number}",
        "file_name": file_name,
        "file_path": file_path,
        "mime_type": mime_type or ("text/plain" if content else ""),
        "size_bytes": int(size_bytes or len((content or "").encode("utf-8"))),
        "content": content or "",
        "source": source,
        "notes": notes.strip(),
        "created_at": timestamp,
        "created_by": created_by,
    }


def normalize_versions(document: Dict[str, Any]) -> List[Dict[str, Any]]:
    raw_versions = document.get("versions") or []
    normalized: List[Dict[str, Any]] = []

    if isinstance(raw_versions, list):
        for index, raw_version in enumerate(raw_versions, start=1):
            if not isinstance(raw_version, dict):
                continue
            version = dict(raw_version)
            version["version_number"] = int(version.get("version_number") or index)
            version["id"] = version.get("id") or str(uuid.uuid4())
            version["label"] = version.get("label") or f"v{version['version_number']}"
            version["file_name"] = version.get("file_name") or ""
            version["file_path"] = version.get("file_path") or ""
            version["mime_type"] = version.get("mime_type") or ""
            version["size_bytes"] = int(version.get("size_bytes") or 0)
            version["content"] = version.get("content") or ""
            version["source"] = version.get("source") or "manual"
            version["notes"] = (version.get("notes") or "").strip()
            version["created_at"] = (
                version.get("created_at")
                or document.get("updated_at")
                or document.get("created_at")
                or utc_now_iso()
            )
            version["created_by"] = (
                version.get("created_by")
                or document.get("user_email")
                or document.get("owner")
                or ""
            )
            if not version["file_name"]:
                fallback = build_version(
                    title=document.get("title") or "document",
                    version_number=version["version_number"],
                    created_by=version["created_by"],
                    content=version["content"],
                    file_path=version["file_path"],
                    mime_type=version["mime_type"],
                    size_bytes=version["size_bytes"],
                    source=version["source"],
                    notes=version["notes"],
                    created_at=version["created_at"],
                    version_id=version["id"],
                )
                version["file_name"] = fallback["file_name"]
            normalized.append(version)

    if not normalized:
        if document.get("content") or document.get("file_path"):
            normalized.append(
                build_version(
                    title=document.get("title") or "document",
                    version_number=1,
                    created_by=document.get("user_email") or document.get("owner") or "",
                    content=document.get("content") or "",
                    file_name=document.get("file_name") or "",
                    file_path=document.get("file_path") or "",
                    mime_type=document.get("mime_type") or "",
                    size_bytes=document.get("size_bytes") or 0,
                    source=document.get("source") or "legacy",
                    notes=document.get("version_notes") or "",
                    created_at=document.get("created_at") or document.get("updated_at"),
                    version_id=document.get("current_version_id"),
                )
            )

    normalized.sort(
        key=lambda version: (
            int(version.get("version_number") or 0),
            version.get("created_at") or "",
        )
    )
    return normalized


def get_current_version(document: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    versions = normalize_versions(document)
    current_version_id = document.get("current_version_id")
    if current_version_id:
        for version in versions:
            if version.get("id") == current_version_id:
                return version
    return versions[-1] if versions else None


def get_library_visibility(document: Dict[str, Any]) -> str:
    return "archived" if bool(document.get("is_archived")) else "active"


def serialize_document(document: Dict[str, Any]) -> Dict[str, Any]:
    normalized = dict(document)
    document_type = normalized_document_type(normalized)
    versions = normalize_versions(normalized)
    current_version = get_current_version({**normalized, "versions": versions}) or {}
    linked_job_ids = normalize_linked_job_ids(normalized)

    normalized["document_type"] = document_type
    normalized["type"] = document_type or normalized.get("type") or ""
    normalized["doc_type"] = normalized.get("doc_type") or document_type
    normalized["status"] = normalize_status(normalized.get("status"))
    normalized["tags"] = normalize_tags(normalized.get("tags"))
    normalized["owner"] = normalized.get("user_email") or normalized.get("owner") or ""
    normalized["created_at"] = normalized.get("created_at") or normalized.get("updated_at") or ""
    normalized["updated_at"] = normalized.get("updated_at") or normalized.get("created_at") or ""
    normalized["is_archived"] = bool(normalized.get("is_archived"))
    normalized["archived_at"] = normalized.get("archived_at") or ""
    normalized["library_visibility"] = get_library_visibility(normalized)
    normalized["is_visible_in_library"] = normalized["library_visibility"] == "active"
    normalized["linked_job_ids"] = linked_job_ids
    normalized["tracked_job_id"] = linked_job_ids[0] if linked_job_ids else None
    normalized["versions"] = versions
    normalized["version_count"] = len(versions)
    normalized["latest_version_number"] = versions[-1]["version_number"] if versions else 0
    normalized["current_version"] = current_version
    normalized["current_version_id"] = current_version.get("id") or ""
    normalized["has_downloadable_version"] = bool(
        current_version.get("file_path") or current_version.get("content")
    )

    if current_version:
        normalized["file_path"] = (
            current_version.get("file_path") or normalized.get("file_path") or ""
        )
        normalized["file_name"] = (
            current_version.get("file_name") or normalized.get("file_name") or ""
        )
        normalized["mime_type"] = (
            current_version.get("mime_type") or normalized.get("mime_type") or ""
        )
        normalized["size_bytes"] = (
            current_version.get("size_bytes") or normalized.get("size_bytes") or 0
        )
        if current_version.get("content"):
            normalized["content"] = current_version["content"]

    return normalized


def build_document_record(
    *,
    current_user: str,
    title: str,
    document_type: str,
    status: str = DEFAULT_DOCUMENT_STATUS,
    tags: Optional[List[str]] = None,
    versions: Optional[List[Dict[str, Any]]] = None,
    linked_job_ids: Optional[List[int]] = None,
    tracked_job_id: Optional[int] = None,
    job_context: Optional[Dict[str, Any]] = None,
    is_archived: bool = False,
) -> Dict[str, Any]:
    timestamp = utc_now_iso()
    job_context = job_context or {}
    linked_job_ids = linked_job_ids or []
    if tracked_job_id is not None and tracked_job_id not in linked_job_ids:
        linked_job_ids.insert(0, tracked_job_id)

    current_version = versions[-1] if versions else {}

    return {
        "user_email": current_user,
        "title": title.strip(),
        "document_type": normalize_document_type_value(document_type),
        "type": normalize_document_type_value(document_type),
        "status": normalize_status(status),
        "tags": normalize_tags(tags or []),
        "is_archived": bool(is_archived),
        "archived_at": timestamp if is_archived else "",
        "linked_job_ids": linked_job_ids,
        "tracked_job_id": linked_job_ids[0] if linked_job_ids else None,
        "versions": versions or [],
        "current_version_id": current_version.get("id") or "",
        "file_path": current_version.get("file_path") or "",
        "file_name": current_version.get("file_name") or "",
        "mime_type": current_version.get("mime_type") or "",
        "size_bytes": current_version.get("size_bytes") or 0,
        "content": current_version.get("content") or "",
        "created_at": timestamp,
        "updated_at": timestamp,
        "job_title": (job_context.get("job_title") or "").strip(),
        "company": (job_context.get("company") or "").strip(),
        "location": (job_context.get("location") or "").strip(),
        "description": (job_context.get("description") or "").strip(),
        "requirements": (job_context.get("requirements") or "").strip(),
        "additional_context": (job_context.get("additional_context") or "").strip(),
    }


def build_duplicate_document(original: Dict[str, Any], current_user: str) -> Dict[str, Any]:
    original_doc = serialize_document(original)
    source_version = original_doc.get("current_version") or {}
    duplicate_version = build_version(
        title=f"Copy of {original_doc.get('title') or 'Untitled'}",
        version_number=1,
        created_by=current_user,
        content=source_version.get("content") or "",
        file_name=source_version.get("file_name") or "",
        file_path=source_version.get("file_path") or "",
        mime_type=source_version.get("mime_type") or "",
        size_bytes=source_version.get("size_bytes") or 0,
        source="duplicate",
        notes="Duplicated from existing document",
    )

    return build_document_record(
        current_user=current_user,
        title=f"Copy of {original_doc.get('title') or 'Untitled'}",
        document_type=original_doc.get("document_type") or "document",
        status=DEFAULT_DOCUMENT_STATUS,
        tags=original_doc.get("tags") or [],
        versions=[duplicate_version],
        linked_job_ids=original_doc.get("linked_job_ids") or [],
        tracked_job_id=original_doc.get("tracked_job_id"),
        job_context={
            "job_title": original_doc.get("job_title", ""),
            "company": original_doc.get("company", ""),
            "location": original_doc.get("location", ""),
            "description": original_doc.get("description", ""),
            "requirements": original_doc.get("requirements", ""),
            "additional_context": original_doc.get("additional_context", ""),
        },
    )
