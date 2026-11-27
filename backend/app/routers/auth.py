from datetime import date
from typing import Optional

import pyodbc
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.database import get_connection
from app.db_errors import db_message
from app.security import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user
)
from app.validation import validate_person_name

router = APIRouter(prefix="/auth", tags=["Authentication"])


# REQUEST MODELS

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    phone: Optional[str] = None
    date_of_birth: Optional[date] = None

    @field_validator("first_name", "last_name")
    @classmethod
    def validate_names(cls, value: str) -> str:
        return validate_person_name(value) or ""


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# REGISTER

@router.post("/register")
def register(data: RegisterRequest):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            "SELECT UserID FROM UserAccounts WHERE Email = ?",
            data.email
        )

        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="Email already registered"
            )

        password = hash_password(data.password)

        cursor.execute("""
            INSERT INTO UserAccounts
                (RoleID, Email, PasswordHash, IsActive, CreatedAt)
            OUTPUT INSERTED.UserID
            VALUES (2, ?, ?, 1, SYSDATETIME())
        """, data.email, password)

        user_id = cursor.fetchone()[0]

        cursor.execute("""
            INSERT INTO Customers
                (UserID, FirstName, LastName, Phone, DateOfBirth, CreatedAt)
            VALUES (?, ?, ?, ?, ?, SYSDATETIME())
        """,
            user_id,
            data.first_name,
            data.last_name,
            data.phone,
            data.date_of_birth
        )

        connection.commit()

        return {
            "message": "Registration successful",
            "user_id": user_id,
            "email": data.email,
            "role": "Customer"
        }

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=500, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# LOGIN

@router.post("/login")
def login(data: LoginRequest):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT UserID, RoleID, PasswordHash, IsActive
            FROM UserAccounts
            WHERE Email = ?
        """, data.email)

        user = cursor.fetchone()

        if not user:
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        user_id, role_id, password_hash, is_active = user

        if not is_active:
            raise HTTPException(
                status_code=403,
                detail="Account is inactive"
            )

        if not verify_password(data.password, password_hash):
            raise HTTPException(
                status_code=401,
                detail="Invalid email or password"
            )

        cursor.execute("""
            UPDATE UserAccounts
            SET LastLoginAt = SYSDATETIME()
            WHERE UserID = ?
        """, user_id)

        connection.commit()

        token = create_access_token(user_id, role_id)

        return {
            "message": "Login successful",
            "access_token": token,
            "token_type": "bearer",
            "user_id": user_id,
            "role_id": role_id
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(status_code=500, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# CURRENT USER

@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                U.UserID,
                U.Email,
                U.RoleID,
                R.RoleName,
                C.FirstName,
                C.LastName
            FROM UserAccounts U
            INNER JOIN Roles R ON U.RoleID = R.RoleID
            LEFT JOIN Customers C ON U.UserID = C.UserID
            WHERE U.UserID = ?
        """, current_user["user_id"])

        user = cursor.fetchone()

        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        return {
            "user_id": user.UserID,
            "email": user.Email,
            "role_id": user.RoleID,
            "role": user.RoleName,
            "first_name": user.FirstName,
            "last_name": user.LastName
        }

    finally:
        cursor.close()
        connection.close()
