from fastapi import Depends, HTTPException
from jose import JWTError, jwt

from app import config


def get_current_user(token: str = Depends(config.oauth2_scheme)) -> str:
    try:
        payload = jwt.decode(token, config.SECRET_KEY, algorithms=[config.ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        return email
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
