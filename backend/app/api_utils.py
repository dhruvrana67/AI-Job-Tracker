from typing import Any, Optional

from fastapi import HTTPException

from app import config


def fetch_record(
    table: str,
    *,
    id_value: Any,
    columns: str = "*",
    id_field: str = "id",
) -> Optional[dict]:
    result = (
        config.supabase.table(table)
        .select(columns)
        .eq(id_field, id_value)
        .execute()
    )
    return result.data[0] if result.data else None


def require_owned_record(
    table: str,
    *,
    id_value: Any,
    current_user: str,
    resource_name: str,
    columns: str = "*",
    id_field: str = "id",
    owner_field: str = "user_email",
) -> dict:
    record = fetch_record(
        table,
        id_value=id_value,
        columns=columns,
        id_field=id_field,
    )
    if not record:
        raise HTTPException(status_code=404, detail=f"{resource_name} not found")

    if record.get(owner_field) != current_user:
        raise HTTPException(status_code=403, detail="Access forbidden")

    return record
