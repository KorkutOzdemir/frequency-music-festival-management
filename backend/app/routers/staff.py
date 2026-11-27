import logging

from fastapi import APIRouter, HTTPException, Depends
import pyodbc
from pydantic import BaseModel, EmailStr, Field, field_validator
from datetime import date, datetime
from typing import Literal
from app.database import get_connection
from app.security import get_current_user, hash_password
from app.validation import validate_person_name
from app.rules import OPEN_EDITION_SQL, db_now
from app.db_errors import db_message

router = APIRouter(prefix="/staff", tags=["Staff Management"])
logger = logging.getLogger(__name__)


# REQUEST MODELS

class StaffCreate(BaseModel):
    user_id: int
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    job_title: str = Field(min_length=2, max_length=80)
    hire_date: date
    employment_status: Literal["ACTIVE", "INACTIVE", "TERMINATED"] = "ACTIVE"

    @field_validator("first_name", "last_name")
    @classmethod
    def validate_names(cls, value: str) -> str:
        return validate_person_name(value) or ""


class StaffUpdate(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=60)
    last_name: str | None = Field(default=None, min_length=1, max_length=60)
    job_title: str | None = Field(default=None, min_length=2, max_length=80)
    employment_status: Literal["ACTIVE", "INACTIVE", "TERMINATED"] | None = None

    @field_validator("first_name", "last_name")
    @classmethod
    def validate_names(cls, value: str | None) -> str | None:
        return validate_person_name(value)


class StaffAccountCreate(BaseModel):
    email: EmailStr = Field(max_length=150)
    password: str = Field(min_length=12, max_length=128)
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    job_title: str = Field(min_length=2, max_length=80)
    hire_date: date
    employment_status: Literal["ACTIVE", "INACTIVE", "TERMINATED"] = "ACTIVE"

    @field_validator("first_name", "last_name")
    @classmethod
    def validate_names(cls, value: str) -> str:
        return validate_person_name(value) or ""


class StaffAssignmentCreate(BaseModel):
    staff_id: int
    edition_id: int
    festival_day_id: int
    assignment_role: str = Field(min_length=1, max_length=80)
    start_time: datetime
    end_time: datetime
    assignment_status: Literal["ASSIGNED", "COMPLETED", "CANCELLED"] = "ASSIGNED"


class StaffAssignmentUpdate(BaseModel):
    staff_id: int | None = None
    edition_id: int | None = None
    festival_day_id: int | None = None
    assignment_role: str | None = Field(default=None, min_length=1, max_length=80)
    start_time: datetime | None = None
    end_time: datetime | None = None
    assignment_status: Literal["ASSIGNED", "COMPLETED", "CANCELLED"] | None = None


def require_admin(current_user):
    if current_user.get("role_id") != 1:
        raise HTTPException(status_code=403, detail="Admin access required")


# 1. GET ALL STAFF

@router.get("/")
def get_all_staff(current_user: dict = Depends(get_current_user)):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                S.StaffID, S.UserID, S.FirstName, S.LastName,
                S.JobTitle, S.HireDate, S.EmploymentStatus, U.Email
            FROM Staff S
            INNER JOIN UserAccounts U ON U.UserID = S.UserID
            ORDER BY StaffID
        """)

        rows = cursor.fetchall()

        return [
            {
                "staff_id": row[0],
                "user_id": row[1],
                "first_name": row[2],
                "last_name": row[3],
                "job_title": row[4],
                "hire_date": row[5],
                "employment_status": row[6],
                "email": row[7]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# ASSIGNMENT OPTIONS FOR ADMIN FORMS

@router.get("/assignment-options")
def get_assignment_options(current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT
                FE.EditionID,
                F.FestivalName,
                FE.EditionYear,
                FD.FestivalDayID,
                FD.FestivalDate
            FROM FestivalEditions FE
            INNER JOIN Festivals F ON F.FestivalID = FE.FestivalID
            INNER JOIN FestivalDays FD ON FD.EditionID = FE.EditionID
            WHERE FE.EditionStatus IN ('ACTIVE', 'PLANNED')
              AND FE.EndDate >= CAST(SYSDATETIME() AS DATE)
              AND FD.FestivalDate >= CAST(SYSDATETIME() AS DATE)
            ORDER BY FD.FestivalDate
        """)
        return [
            {
                "edition_id": row[0],
                "festival_name": row[1],
                "edition_year": row[2],
                "festival_day_id": row[3],
                "festival_date": row[4],
            }
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


# 2. GET STAFF DETAILS

@router.get("/{staff_id}")
def get_staff_details(
    staff_id: int,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                S.StaffID, S.UserID, S.FirstName, S.LastName,
                S.JobTitle, S.HireDate, S.EmploymentStatus, U.Email
            FROM Staff S
            INNER JOIN UserAccounts U ON U.UserID = S.UserID
            WHERE S.StaffID = ?
        """, staff_id)

        row = cursor.fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Staff member not found")

        return {
            "staff_id": row[0],
            "user_id": row[1],
            "first_name": row[2],
            "last_name": row[3],
            "job_title": row[4],
            "hire_date": row[5],
            "employment_status": row[6],
            "email": row[7]
        }

    finally:
        cursor.close()
        connection.close()


# 3. CREATE STAFF MEMBER

@router.post("/")
def create_staff(
    data: StaffCreate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT UserID, RoleID
            FROM UserAccounts
            WHERE UserID = ?
        """, data.user_id)

        user = cursor.fetchone()

        if user is None:
            raise HTTPException(status_code=404, detail="User account not found")

        if user[1] != 3:
            raise HTTPException(
                status_code=400,
                detail="User must have the STAFF role"
            )

        cursor.execute("""
            INSERT INTO Staff (
                UserID, FirstName, LastName,
                JobTitle, HireDate, EmploymentStatus
            )
            VALUES (?, ?, ?, ?, ?, ?)
        """,
            data.user_id,
            data.first_name,
            data.last_name,
            data.job_title,
            data.hire_date,
            data.employment_status
        )

        connection.commit()

        return {"message": "Staff member created successfully"}

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# 4. UPDATE STAFF MEMBER

@router.put("/{staff_id}")
def update_staff(
    staff_id: int,
    data: StaffUpdate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT EmploymentStatus
            FROM Staff
            WHERE StaffID = ?
        """, staff_id)
        existing = cursor.fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Staff member not found")

        cursor.execute("""
            UPDATE Staff
            SET
                FirstName = COALESCE(?, FirstName),
                LastName = COALESCE(?, LastName),
                JobTitle = COALESCE(?, JobTitle),
                EmploymentStatus = COALESCE(?, EmploymentStatus)
            WHERE StaffID = ?
        """,
            data.first_name,
            data.last_name,
            data.job_title,
            data.employment_status,
            staff_id
        )

        cancelled_assignments = 0
        if data.employment_status in ("INACTIVE", "TERMINATED") and data.employment_status != existing[0]:
            cursor.execute("""
                UPDATE StaffAssignments
                SET AssignmentStatus = 'CANCELLED'
                WHERE StaffID = ?
                  AND AssignmentStatus = 'ASSIGNED'
                  AND EndTime > SYSDATETIME()
            """, staff_id)
            cancelled_assignments = max(cursor.rowcount, 0)
        connection.commit()

        return {"message": "Staff information updated successfully", "cancelled_assignments": cancelled_assignments}

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# 5. GET STAFF ASSIGNMENTS

@router.get("/{staff_id}/assignments")
def get_staff_assignments(
    staff_id: int,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                SA.AssignmentID,
                SA.StaffID,
                SA.EditionID,
                SA.FestivalDayID,
                SA.AssignmentRole,
                SA.StartTime,
                SA.EndTime,
                SA.AssignmentStatus,
                F.FestivalName,
                FE.EditionYear,
                FD.FestivalDate
            FROM StaffAssignments SA
            INNER JOIN FestivalEditions FE ON FE.EditionID = SA.EditionID
            INNER JOIN Festivals F ON F.FestivalID = FE.FestivalID
            LEFT JOIN FestivalDays FD
                ON FD.FestivalDayID = SA.FestivalDayID
               AND FD.EditionID = SA.EditionID
            WHERE SA.StaffID = ?
            ORDER BY SA.StartTime
        """, staff_id)

        rows = cursor.fetchall()

        return [
            {
                "assignment_id": row[0],
                "staff_id": row[1],
                "edition_id": row[2],
                "festival_day_id": row[3],
                "assignment_role": row[4],
                "start_time": row[5],
                "end_time": row[6],
                "assignment_status": row[7],
                "festival_name": row[8],
                "edition_year": row[9],
                "festival_date": row[10]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# ASSIGNMENT VALIDATION

def validate_assignment(cursor, staff_id, edition_id, festival_day_id,
                        start_time, end_time, assignment_status,
                        exclude_assignment_id=None, skip_time_rules=False):
    if end_time <= start_time:
        raise HTTPException(status_code=400, detail="End time must be after start time")
    if start_time.tzinfo or end_time.tzinfo:
        raise HTTPException(status_code=400, detail="Assignment times must use festival local time")

    cursor.execute("""
        SELECT S.EmploymentStatus
        FROM Staff S WITH (UPDLOCK, HOLDLOCK)
        WHERE S.StaffID = ?
    """, staff_id)
    staff = cursor.fetchone()
    if staff is None:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if assignment_status == "ASSIGNED" and staff[0] != "ACTIVE":
        raise HTTPException(status_code=400, detail="Only active staff can receive assignments")

    cursor.execute("""
        SELECT FD.FestivalDate, FE.EditionStatus, FE.EndDate
        FROM FestivalDays FD
        INNER JOIN FestivalEditions FE
            ON FE.EditionID = FD.EditionID
        WHERE FD.FestivalDayID = ?
          AND FE.EditionID = ?
    """, festival_day_id, edition_id)
    festival_day = cursor.fetchone()
    if festival_day is None:
        raise HTTPException(status_code=400, detail="Festival day does not belong to the selected edition")
    if start_time.date() != festival_day[0] or end_time.date() != festival_day[0]:
        raise HTTPException(status_code=400, detail="Assignment times must fall on the selected festival day")
    if not skip_time_rules and start_time < db_now(cursor):
        raise HTTPException(status_code=400, detail="Assignment start time cannot be in the past.")

    if assignment_status == "ASSIGNED":
        if not skip_time_rules:
            if end_time <= db_now(cursor):
                raise HTTPException(status_code=400, detail="Assignment must end in the future.")
            cursor.execute(f"""
                SELECT FE.EditionID FROM FestivalEditions FE
                WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}
            """, edition_id)
            if cursor.fetchone() is None:
                raise HTTPException(status_code=400, detail="New assignments require an open festival edition")
        cursor.execute("""
            SELECT AssignmentID
            FROM StaffAssignments WITH (UPDLOCK, HOLDLOCK)
            WHERE StaffID = ?
              AND AssignmentStatus = 'ASSIGNED'
              AND StartTime < ?
              AND EndTime > ?
              AND AssignmentID <> COALESCE(?, -1)
        """, staff_id, end_time, start_time, exclude_assignment_id)
        if cursor.fetchone() is not None:
            raise HTTPException(status_code=409, detail="This staff member already has an overlapping assignment")


# 6. CREATE STAFF ASSIGNMENT

@router.post("/assignments")
def create_staff_assignment(
    data: StaffAssignmentCreate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE")
        validate_assignment(
            cursor, data.staff_id, data.edition_id, data.festival_day_id,
            data.start_time, data.end_time, data.assignment_status
        )
        cursor.execute("""
            SET NOCOUNT ON;

            INSERT INTO StaffAssignments (
                StaffID,
                EditionID,
                FestivalDayID,
                AssignmentRole,
                StartTime,
                EndTime,
                AssignmentStatus
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)

            SELECT CAST(SCOPE_IDENTITY() AS INT) AS AssignmentID;
        """,
            data.staff_id,
            data.edition_id,
            data.festival_day_id,
            data.assignment_role,
            data.start_time,
            data.end_time,
            data.assignment_status
        )

        assignment_id = cursor.fetchone()[0]
        connection.commit()

        return {
            "message": "Staff assignment created successfully",
            "assignment_id": assignment_id
        }

    except HTTPException:
        connection.rollback()
        raise

    except pyodbc.Error as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    except Exception:
        connection.rollback()
        logger.exception("Failed to create staff assignment")
        raise HTTPException(status_code=500, detail="Staff assignment could not be saved")

    finally:
        cursor.close()
        connection.close()


# 7. UPDATE STAFF ASSIGNMENT

@router.put("/assignments/{assignment_id}")
def update_staff_assignment(
    assignment_id: int,
    data: StaffAssignmentUpdate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE")
        cursor.execute("""
            SELECT StaffID, EditionID, FestivalDayID, AssignmentRole,
                   StartTime, EndTime, AssignmentStatus
            FROM StaffAssignments WITH (UPDLOCK, HOLDLOCK)
            WHERE AssignmentID = ?
        """, assignment_id)
        existing = cursor.fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Staff assignment not found")

        values = {
            "staff_id": data.staff_id if data.staff_id is not None else existing[0],
            "edition_id": data.edition_id if data.edition_id is not None else existing[1],
            "festival_day_id": data.festival_day_id if data.festival_day_id is not None else existing[2],
            "assignment_role": data.assignment_role if data.assignment_role is not None else existing[3],
            "start_time": data.start_time if data.start_time is not None else existing[4],
            "end_time": data.end_time if data.end_time is not None else existing[5],
            "assignment_status": data.assignment_status if data.assignment_status is not None else existing[6],
        }
        scheduling_fields_changed = any((
            values["staff_id"] != existing[0],
            values["edition_id"] != existing[1],
            values["festival_day_id"] != existing[2],
            values["start_time"] != existing[4],
            values["end_time"] != existing[5],
        ))
        skip_time_rules = not scheduling_fields_changed and (
            values["assignment_status"] == existing[6]
            or values["assignment_status"] in ("COMPLETED", "CANCELLED")
        )
        validate_assignment(
            cursor, values["staff_id"], values["edition_id"],
            values["festival_day_id"], values["start_time"],
            values["end_time"], values["assignment_status"], assignment_id,
            skip_time_rules=skip_time_rules
        )
        cursor.execute("""
            UPDATE StaffAssignments
            SET StaffID = ?, EditionID = ?, FestivalDayID = ?,
                AssignmentRole = ?, StartTime = ?, EndTime = ?,
                AssignmentStatus = ?
            WHERE AssignmentID = ?
        """,
            values["staff_id"], values["edition_id"], values["festival_day_id"],
            values["assignment_role"], values["start_time"], values["end_time"],
            values["assignment_status"], assignment_id
        )
        connection.commit()
        return {"message": "Staff assignment updated successfully", "assignment_id": assignment_id}
    except HTTPException:
        connection.rollback()
        raise
    except pyodbc.Error as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    except Exception:
        connection.rollback()
        logger.exception("Failed to update staff assignment %s", assignment_id)
        raise HTTPException(status_code=500, detail="Staff assignment could not be updated")
    finally:
        cursor.close()
        connection.close()


# 8. CREATE STAFF ACCOUNT AND PROFILE ATOMICALLY

@router.post("/accounts", status_code=201)
def create_staff_account(
    data: StaffAccountCreate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT UserID FROM UserAccounts WHERE Email = ?", str(data.email))
        if cursor.fetchone() is not None:
            raise HTTPException(status_code=409, detail="Email already registered")

        password_hash = hash_password(data.password)
        cursor.execute("""
            INSERT INTO UserAccounts (RoleID, Email, PasswordHash, IsActive, CreatedAt)
            OUTPUT INSERTED.UserID
            VALUES (3, ?, ?, 1, SYSDATETIME())
        """, str(data.email), password_hash)
        user_id = cursor.fetchone()[0]
        cursor.execute("""
            INSERT INTO Staff (
                UserID, FirstName, LastName, JobTitle, HireDate, EmploymentStatus
            )
            OUTPUT INSERTED.StaffID
            VALUES (?, ?, ?, ?, ?, ?)
        """, user_id, data.first_name.strip(), data.last_name.strip(),
            data.job_title.strip(), data.hire_date, data.employment_status)
        staff_id = cursor.fetchone()[0]
        connection.commit()
        return {
            "message": "Staff account created successfully",
            "staff_id": staff_id,
            "user_id": user_id,
            "email": str(data.email),
            "role_id": 3,
        }
    except HTTPException:
        connection.rollback()
        raise
    except pyodbc.IntegrityError:
        connection.rollback()
        raise HTTPException(status_code=409, detail="Email or staff account already exists")
    except Exception:
        connection.rollback()
        logger.exception("Failed to create staff account for %s", data.email)
        raise HTTPException(status_code=500, detail="Staff account could not be created")
    finally:
        cursor.close()
        connection.close()
