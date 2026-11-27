from datetime import datetime, timedelta, timezone
import os
from pathlib import Path

import jwt
from dotenv import load_dotenv
from pwdlib import PasswordHash
from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.database import get_connection

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer()

SECRET_KEY = os.getenv("JWT_SECRET_KEY")
ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
TOKEN_EXPIRE_MINUTES = int(
    os.getenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "60")
)

MINIMUM_KEY_LENGTHS = {
    "HS256": 32,
    "HS384": 48,
    "HS512": 64,
}

if ALGORITHM not in MINIMUM_KEY_LENGTHS:
    raise RuntimeError("JWT_ALGORITHM must be HS256, HS384, or HS512")

if SECRET_KEY is None or len(SECRET_KEY.encode("utf-8")) < MINIMUM_KEY_LENGTHS[ALGORITHM]:
    raise RuntimeError(
        "JWT_SECRET_KEY must be configured with a sufficiently long key for the selected algorithm"
    )

if TOKEN_EXPIRE_MINUTES <= 0:
    raise RuntimeError("JWT_ACCESS_TOKEN_EXPIRE_MINUTES must be positive")

def hash_password(password: str) -> str:
    return password_hash.hash(password)

def verify_password(password: str, hashed_password: str) -> bool:
    return password_hash.verify(password, hashed_password)

def create_access_token(user_id: int, role_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user_id),
        "role_id": role_id,
        "exp": expire
    }

    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)
):
    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = int(payload["sub"])

    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            "SELECT RoleID, IsActive FROM UserAccounts WHERE UserID = ?",
            user_id
        )
        account = cursor.fetchone()
    finally:
        cursor.close()
        connection.close()

    if account is None or not account[1]:
        raise HTTPException(
            status_code=401,
            detail="User account is inactive or no longer exists"
        )

    return {
        "user_id": user_id,
        "role_id": int(account[0])
    }
