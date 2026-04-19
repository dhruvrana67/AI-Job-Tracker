import os
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app import config
from app.auth_utils import get_current_user

router = APIRouter()


@router.post("/documents/{document_id}/archive")
def archive_document(document_id: int, current_user: str = Depends(get_current_user)):
    # Verify ownership
    doc_check = (
        config.supabase.table("documents")
        .select("user_email")
        .eq("id", document_id)
        .execute()
    )
    if not doc_check.data or doc_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # Update status
    result = (
        config.supabase.table("documents")
        .update({"is_archived": True})
        .eq("id", document_id)
        .execute()
    )

    return {"message": "Document archived", "document": result.data[0]}


@router.post("/documents/{document_id}/restore")
def restore_document(document_id: int, current_user: str = Depends(get_current_user)):
    # Verify ownership
    doc_check = (
        config.supabase.table("documents")
        .select("user_email")
        .eq("id", document_id)
        .execute()
    )
    if not doc_check.data or doc_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # Update status
    result = (
        config.supabase.table("documents")
        .update({"is_archived": False})
        .eq("id", document_id)
        .execute()
    )

    return {"message": "Document restored", "document": result.data[0]}


class DocumentRenameRequest(BaseModel):
    title: str


@router.put("/documents/{document_id}/rename")
def rename_document(
    document_id: int,
    payload: DocumentRenameRequest,
    current_user: str = Depends(get_current_user),
):
    # 1. Verify ownership
    doc_check = (
        config.supabase.table("documents")
        .select("user_email")
        .eq("id", document_id)
        .execute()
    )
    if not doc_check.data or doc_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    # 2. Update the title
    result = (
        config.supabase.table("documents")
        .update({"title": payload.title})
        .eq("id", document_id)
        .execute()
    )

    return {"message": "Document renamed successfully", "document": result.data[0]}


@router.post("/documents/{document_id}/duplicate")
def duplicate_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Fetch the original document
    doc_check = (
        config.supabase.table("documents")
        .select("*")
        .eq("id", document_id)
        .execute()
    )
    if not doc_check.data or doc_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    original_doc = doc_check.data[0]

    # 2. Prepare the duplicated payload
    duplicate_data = {
        "user_email": current_user,
        "title": f"Copy of {original_doc.get('title', 'Untitled')}",
        "type": original_doc.get("type"),
        "status": "Draft",  # Reset status for the new copy
        "tags": original_doc.get("tags", []),
        "is_archived": False
    }

    # 3. Insert the new duplicated record
    result = config.supabase.table("documents").insert(duplicate_data).execute()

    return {"message": "Document duplicated successfully", "document": result.data[0]}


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
    # 1. Fetch all active (non-archived) documents for the user
    result = (
        config.supabase.table("documents")
        .select("*")
        .eq("user_email", current_user)
        .eq("is_archived", False)
        .execute()
    )
    documents = result.data or []

    # 2. Apply Filters
    if doc_type:
        documents = [d for d in documents if d.get("type") == doc_type]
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

    # 3. Apply Sorting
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
            key=lambda d: d.get("created_at") or "",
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
    # 1. Validate file extension
    allowed_extensions = {".pdf", ".docx", ".txt"}
    _, file_ext = os.path.splitext(file.filename or "")
    
    if file_ext.lower() not in allowed_extensions:
        raise HTTPException(
            status_code=400, 
            detail="Invalid file type. Only PDF, DOCX, and TXT are allowed."
        )

    # 2. Upload the file to Supabase Storage
    file_bytes = await file.read()
    
    # Generate a unique filename using UUID to prevent naming collisions
    unique_filename = f"{current_user}/{uuid.uuid4()}{file_ext}"
    
    try:
        config.supabase.storage.from_("documents").upload(
            path=unique_filename,
            file=file_bytes,
            file_options={"content-type": file.content_type}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Storage upload failed: {str(e)}")

    # 3. Create the database record
    tag_list = [t.strip() for t in tags.split(",")] if tags else []

    doc_record = {
        "user_email": current_user,
        "title": title,
        "type": doc_type,
        "status": "Draft",
        "tags": tag_list,
        "is_archived": False,
        "file_path": unique_filename,
    }

    result = config.supabase.table("documents").insert(doc_record).execute()

    return {"message": "Document uploaded successfully", "document": result.data[0]}


@router.get("/documents/{document_id}/download")
def download_document(document_id: int, current_user: str = Depends(get_current_user)):
    # 1. Verify ownership and get the file path
    doc_check = (
        config.supabase.table("documents")
        .select("user_email, file_path")
        .eq("id", document_id)
        .execute()
    )
    if not doc_check.data or doc_check.data[0]["user_email"] != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    file_path = doc_check.data[0].get("file_path")
    if not file_path:
        raise HTTPException(status_code=404, detail="No file found for this document")

    # 2. Generate a 60-second secure download link directly from Supabase Storage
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
