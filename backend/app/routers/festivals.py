import pyodbc

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import Optional

from app.database import get_connection
from app.security import get_current_user
from app.rules import OPEN_EDITION_SQL
from app.db_errors import db_message

router = APIRouter(prefix="/festivals", tags=["Festival Management"])


# REQUEST MODELS

class FestivalCreate(BaseModel):
    festival_name: str = Field(min_length=2, max_length=150)
    description: Optional[str] = None
    website: Optional[str] = None
    organizer_name: str = Field(min_length=2, max_length=150)


class FestivalUpdate(BaseModel):
    festival_name: str = Field(min_length=2, max_length=150)
    description: Optional[str] = None
    website: Optional[str] = None
    organizer_name: str = Field(min_length=2, max_length=150)


# ADMIN AUTHORIZATION

def check_admin(current_user: dict):
    if current_user["role_id"] != 1:
        raise HTTPException(
            status_code=403,
            detail="Admin access required"
        )


# GET ALL FESTIVALS

@router.get("/")
def get_festivals():

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                FestivalID,
                FestivalName,
                Description,
                Website,
                OrganizerName,
                CreatedAt
            FROM Festivals
            ORDER BY FestivalName
        """)

        rows = cursor.fetchall()

        festivals = []

        for row in rows:
            festivals.append({
                "festival_id": row[0],
                "festival_name": row[1],
                "description": row[2],
                "website": row[3],
                "organizer_name": row[4],
                "created_at": row[5]
            })

        return festivals

    finally:
        cursor.close()
        connection.close()


# GET FESTIVAL DETAILS

@router.get("/{festival_id}")
def get_festival(festival_id: int):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                FestivalID,
                FestivalName,
                Description,
                Website,
                OrganizerName,
                CreatedAt
            FROM Festivals
            WHERE FestivalID = ?
        """, festival_id)

        row = cursor.fetchone()

        if not row:
            raise HTTPException(
                status_code=404,
                detail="Festival not found"
            )

        return {
            "festival_id": row[0],
            "festival_name": row[1],
            "description": row[2],
            "website": row[3],
            "organizer_name": row[4],
            "created_at": row[5]
        }

    finally:
        cursor.close()
        connection.close()


# GET FESTIVAL EDITIONS

@router.get("/{festival_id}/editions")
def get_festival_editions(festival_id: int):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                FE.EditionID,
                FE.EditionYear,
                FE.StartDate,
                FE.EndDate,
                FE.EditionStatus,
                V.VenueID,
                V.VenueName,
                V.City,
                V.Country,
                CASE WHEN {OPEN_EDITION_SQL} THEN 1 ELSE 0 END AS IsOpen
            FROM FestivalEditions FE
            INNER JOIN Venues V
                ON FE.VenueID = V.VenueID
            WHERE FE.FestivalID = ?
            ORDER BY CASE WHEN {OPEN_EDITION_SQL} THEN 0 ELSE 1 END,
                CASE WHEN {OPEN_EDITION_SQL} THEN FE.StartDate END ASC,
                CASE WHEN NOT ({OPEN_EDITION_SQL}) THEN FE.EditionYear END DESC
        """.format(OPEN_EDITION_SQL=OPEN_EDITION_SQL), festival_id)

        rows = cursor.fetchall()

        return [
            {
                "edition_id": row[0],
                "edition_year": row[1],
                "start_date": row[2],
                "end_date": row[3],
                "edition_status": row[4],
                "venue_id": row[5],
                "venue_name": row[6],
                "city": row[7],
                "country": row[8],
                "is_open": bool(row[9]),
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# CREATE FESTIVAL (ADMIN ONLY)

@router.post("/")
def create_festival(
    data: FestivalCreate,
    current_user: dict = Depends(get_current_user)
):

    check_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            INSERT INTO Festivals
                (FestivalName, Description, Website,
                 OrganizerName, CreatedAt)
            OUTPUT INSERTED.FestivalID
            VALUES (?, ?, ?, ?, SYSDATETIME())
        """,
            data.festival_name,
            data.description,
            data.website,
            data.organizer_name
        )

        festival_id = cursor.fetchone()[0]

        connection.commit()

        return {
            "message": "Festival created successfully",
            "festival_id": festival_id
        }

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# UPDATE FESTIVAL (ADMIN ONLY)

@router.put("/{festival_id}")
def update_festival(
    festival_id: int,
    data: FestivalUpdate,
    current_user: dict = Depends(get_current_user)
):

    check_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            UPDATE Festivals
            SET
                FestivalName = ?,
                Description = ?,
                Website = ?,
                OrganizerName = ?
            WHERE FestivalID = ?
        """,
            data.festival_name,
            data.description,
            data.website,
            data.organizer_name,
            festival_id
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Festival not found"
            )

        connection.commit()

        return {
            "message": "Festival updated successfully",
            "festival_id": festival_id
        }

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()
