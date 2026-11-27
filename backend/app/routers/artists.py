from datetime import datetime
from typing import Literal, Optional
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from app.database import get_connection
from app.db_errors import db_message
from app.rules import db_now
from app.security import get_current_user

router = APIRouter(prefix="/artists", tags=["Artist & Performance"])


# REQUEST MODELS

class ArtistCreate(BaseModel):
    artist_name: str = Field(min_length=2, max_length=150)
    biography: Optional[str] = Field(default=None, max_length=1000)
    country: Optional[str] = Field(default=None, max_length=100)
    website: Optional[str] = Field(default=None, max_length=255)
    artist_type: Literal["BAND", "SOLO", "DJ"]


class ArtistUpdate(ArtistCreate):
    pass


class PerformanceCreate(BaseModel):
    edition_id: int
    festival_day_id: int
    stage_id: int
    performance_name: str = Field(min_length=1, max_length=150)
    start_time: datetime
    end_time: datetime
    performance_status: Literal["SCHEDULED", "ONGOING", "COMPLETED", "CANCELLED"] = "SCHEDULED"
    artist_id: Optional[int] = Field(default=None, gt=0)


class PerformanceArtistCreate(BaseModel):
    artist_id: int
    performance_role: Optional[str] = Field(default=None, max_length=50)
    display_order: int = Field(ge=1, le=32767)


def check_admin(current_user: dict):
    if current_user["role_id"] != 1:
        raise HTTPException(
            status_code=403,
            detail="Admin access required"
        )


# 1. GET ALL ARTISTS

@router.get("/")
def get_artists():

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                ArtistID,
                ArtistName,
                Biography,
                Country,
                Website,
                ArtistType
            FROM Artists
            ORDER BY ArtistName
        """)

        rows = cursor.fetchall()

        return [
            {
                "artist_id": row[0],
                "artist_name": row[1],
                "biography": row[2],
                "country": row[3],
                "website": row[4],
                "artist_type": row[5]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 2. GET ARTIST DETAILS

@router.get("/{artist_id}")
def get_artist(artist_id: int):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                ArtistID,
                ArtistName,
                Biography,
                Country,
                Website,
                ArtistType
            FROM Artists
            WHERE ArtistID = ?
        """, artist_id)

        row = cursor.fetchone()

        if not row:
            raise HTTPException(
                status_code=404,
                detail="Artist not found"
            )

        return {
            "artist_id": row[0],
            "artist_name": row[1],
            "biography": row[2],
            "country": row[3],
            "website": row[4],
            "artist_type": row[5]
        }

    finally:
        cursor.close()
        connection.close()


# 3. CREATE ARTIST (ADMIN)

@router.post("/")
def create_artist(
    data: ArtistCreate,
    current_user: dict = Depends(get_current_user)
):

    check_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            INSERT INTO Artists
                (ArtistName, Biography, Country, Website, ArtistType)
            OUTPUT INSERTED.ArtistID
            VALUES (?, ?, ?, ?, ?)
        """,
            data.artist_name,
            data.biography,
            data.country,
            data.website,
            data.artist_type
        )

        artist_id = cursor.fetchone()[0]
        connection.commit()

        return {
            "message": "Artist created successfully",
            "artist_id": artist_id
        }

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=500, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# 4. UPDATE ARTIST (ADMIN)

@router.put("/{artist_id}")
def update_artist(
    artist_id: int,
    data: ArtistUpdate,
    current_user: dict = Depends(get_current_user)
):

    check_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            UPDATE Artists
            SET
                ArtistName = ?,
                Biography = ?,
                Country = ?,
                Website = ?,
                ArtistType = ?
            WHERE ArtistID = ?
        """,
            data.artist_name,
            data.biography,
            data.country,
            data.website,
            data.artist_type,
            artist_id
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Artist not found"
            )

        connection.commit()

        return {"message": "Artist updated successfully"}

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=500, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# 5. GET ALL GENRES

@router.get("/genres/all")
def get_genres():

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT GenreID, GenreName, Description
            FROM Genres
            ORDER BY GenreName
        """)

        rows = cursor.fetchall()

        return [
            {
                "genre_id": row[0],
                "genre_name": row[1],
                "description": row[2]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 6. GET ARTIST GENRES

@router.get("/{artist_id}/genres")
def get_artist_genres(artist_id: int):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT G.GenreID, G.GenreName
            FROM ArtistGenres AG
            INNER JOIN Genres G ON AG.GenreID = G.GenreID
            WHERE AG.ArtistID = ?
            ORDER BY G.GenreName
        """, artist_id)

        rows = cursor.fetchall()

        return [
            {
                "genre_id": row[0],
                "genre_name": row[1]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 7. GET FESTIVAL PERFORMANCE SCHEDULE

@router.get("/schedule/edition/{edition_id}")
def get_performance_schedule(edition_id: int):

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT
                P.PerformanceID,
                P.PerformanceName,
                P.StartTime,
                P.EndTime,
                P.PerformanceStatus,
                P.FestivalDayID,
                P.StageID,
                FD.FestivalDate,
                S.StageName,
                A.ArtistID,
                A.ArtistName
            FROM Performances P
            INNER JOIN FestivalDays FD ON FD.FestivalDayID = P.FestivalDayID
            INNER JOIN Stages S ON P.StageID = S.StageID
            LEFT JOIN PerformanceArtists PA
                ON P.PerformanceID = PA.PerformanceID
            LEFT JOIN Artists A
                ON PA.ArtistID = A.ArtistID
            WHERE P.EditionID = ?
            ORDER BY P.StartTime, PA.DisplayOrder
        """, edition_id)

        rows = cursor.fetchall()

        return [
            {
                "performance_id": row[0],
                "performance_name": row[1],
                "start_time": row[2],
                "end_time": row[3],
                "status": row[4],
                "festival_day_id": row[5],
                "stage_id": row[6],
                "festival_date": row[7],
                "stage_name": row[8],
                "artist_id": row[9],
                "artist_name": row[10]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 8. CREATE PERFORMANCE (ADMIN)

def _validate_performance(cursor, data: PerformanceCreate, exclude_id: int | None = None):
    if data.start_time.tzinfo or data.end_time.tzinfo:
        raise HTTPException(status_code=400, detail="Performance times must use festival local time.")
    cursor.execute("""
        SELECT FD.FestivalDate, FE.StartDate, FE.EndDate
        FROM FestivalEditions FE
        JOIN FestivalDays FD ON FD.EditionID = FE.EditionID
        JOIN EditionStages ES ON ES.EditionID = FE.EditionID
        WHERE FE.EditionID = ? AND FD.FestivalDayID = ? AND ES.StageID = ?
    """, data.edition_id, data.festival_day_id, data.stage_id)
    edition_context = cursor.fetchone()
    if edition_context is None:
        raise HTTPException(
            status_code=400,
            detail="Choose a festival day and stage assigned to the selected edition.",
        )
    festival_date, edition_start, edition_end = edition_context
    if not edition_start <= festival_date <= edition_end:
        raise HTTPException(status_code=400, detail="Festival day must fall within the edition dates.")
    if data.start_time.date() != festival_date or data.end_time.date() != festival_date:
        raise HTTPException(status_code=400, detail="Performance times must fall on the selected festival day.")
    if data.end_time <= data.start_time:
        raise HTTPException(status_code=400, detail="End time must be after start time.")
    if data.start_time < db_now(cursor):
        raise HTTPException(status_code=400, detail="Performance start time cannot be in the past.")
    cursor.execute("""
        SELECT TOP (1) PerformanceID FROM Performances
        WHERE FestivalDayID = ? AND StageID = ?
          AND StartTime < ? AND EndTime > ?
          AND PerformanceID <> COALESCE(?, -1)
    """, data.festival_day_id, data.stage_id, data.end_time, data.start_time, exclude_id)
    if cursor.fetchone():
        raise HTTPException(status_code=409, detail="This stage already has a performance at that time.")
    if data.artist_id is not None:
        cursor.execute("SELECT ArtistID FROM Artists WHERE ArtistID = ?", data.artist_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Choose an existing artist.")


def _save_performance_artist(cursor, performance_id: int, artist_id: int | None):
    if artist_id is None:
        return
    cursor.execute(
        "SELECT TOP (1) ArtistID FROM PerformanceArtists WHERE PerformanceID = ? ORDER BY DisplayOrder",
        performance_id,
    )
    existing = cursor.fetchone()
    if existing is None:
        cursor.execute("""
            INSERT INTO PerformanceArtists (PerformanceID, ArtistID, PerformanceRole, DisplayOrder)
            VALUES (?, ?, NULL, 1)
        """, performance_id, artist_id)
    elif existing[0] != artist_id:
        cursor.execute(
            "SELECT 1 FROM PerformanceArtists WHERE PerformanceID = ? AND ArtistID = ?",
            performance_id, artist_id,
        )
        if not cursor.fetchone():
            cursor.execute(
                "UPDATE PerformanceArtists SET ArtistID = ? WHERE PerformanceID = ? AND ArtistID = ?",
                artist_id, performance_id, existing[0],
            )

@router.post("/performances")
def create_performance(
    data: PerformanceCreate,
    current_user: dict = Depends(get_current_user)
):

    check_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
            _validate_performance(cursor, data)
            cursor.execute("""
                DECLARE @NewPerformance TABLE (
                    PerformanceID INT
                );

                INSERT INTO Performances
                    (EditionID, FestivalDayID, StageID,
                     PerformanceName, StartTime, EndTime,
                     PerformanceStatus)
                OUTPUT INSERTED.PerformanceID
                INTO @NewPerformance
                VALUES (?, ?, ?, ?, ?, ?, ?);

                SELECT PerformanceID FROM @NewPerformance;
            """,
                data.edition_id,
                data.festival_day_id,
                data.stage_id,
                data.performance_name,
                data.start_time,
                data.end_time,
                data.performance_status
            )

            while cursor.description is None:
                if not cursor.nextset():
                    raise Exception("Performance ID could not be retrieved.")

            result = cursor.fetchone()
            if result is None:
                raise Exception("Performance was not created.")

            performance_id = result[0]
            _save_performance_artist(cursor, performance_id, data.artist_id)
            connection.commit()

            return {
                "message": "Performance created successfully",
                "performance_id": performance_id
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


@router.put("/performances/{performance_id}")
def update_performance(
    performance_id: int,
    data: PerformanceCreate,
    current_user: dict = Depends(get_current_user),
):
    check_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT PerformanceID FROM Performances WHERE PerformanceID = ?", performance_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Performance not found.")
        _validate_performance(cursor, data, performance_id)
        cursor.execute("""
            UPDATE Performances
            SET EditionID = ?, FestivalDayID = ?, StageID = ?, PerformanceName = ?,
                StartTime = ?, EndTime = ?, PerformanceStatus = ?
            WHERE PerformanceID = ?
        """, data.edition_id, data.festival_day_id, data.stage_id,
            data.performance_name, data.start_time, data.end_time,
            data.performance_status, performance_id)
        _save_performance_artist(cursor, performance_id, data.artist_id)
        connection.commit()
        return {"message": "Performance updated successfully"}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=500, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()

@router.post("/performances/{performance_id}/artists")
def add_artist_to_performance(
    performance_id: int,
    data: PerformanceArtistCreate,
    current_user: dict = Depends(get_current_user)
):
    if current_user.get("role_id") != 1:
        raise HTTPException(status_code=403, detail="Admin access required")

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            INSERT INTO PerformanceArtists
                (PerformanceID, ArtistID, PerformanceRole, DisplayOrder)
            VALUES (?, ?, ?, ?)
        """,
            performance_id,
            data.artist_id,
            data.performance_role,
            data.display_order
        )

        connection.commit()

        return {
            "message": "Artist added to performance successfully"
        }

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=500, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()
