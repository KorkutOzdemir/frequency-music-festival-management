import logging
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.database import get_connection
from app.security import get_current_user
from app.rules import OPEN_EDITION_SQL, db_today
from app.db_errors import db_message

MAX_EDITION_DAYS = 31

router = APIRouter(tags=["Festival Setup"])
logger = logging.getLogger(__name__)


def require_admin(current_user: dict) -> None:
    if current_user.get("role_id") != 1:
        raise HTTPException(status_code=403, detail="Admin access required")


class VenueInput(BaseModel):
    venue_name: str = Field(min_length=2, max_length=150)
    address: str = Field(min_length=2, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    country: str = Field(min_length=2, max_length=100)
    capacity: int = Field(gt=0)
    description: Optional[str] = Field(default=None, max_length=1000)


class EditionInput(BaseModel):
    edition_year: int = Field(ge=1900, le=2200)
    start_date: date
    end_date: date
    venue_id: int = Field(gt=0)
    edition_status: Literal["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"] = "PLANNED"


class FestivalDayInput(BaseModel):
    festival_date: date
    day_description: Optional[str] = Field(default=None, max_length=150)


class StageInput(BaseModel):
    stage_name: str = Field(min_length=2, max_length=150)
    capacity: int = Field(gt=0)
    description: Optional[str] = Field(default=None, max_length=1000)


@router.get("/venues/")
def get_venues():
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT VenueID, VenueName, Address, City, Country, Capacity, Description
            FROM Venues
            ORDER BY VenueName
        """)
        return [
            {
                "venue_id": row[0], "venue_name": row[1], "address": row[2],
                "city": row[3], "country": row[4], "capacity": row[5],
                "description": row[6],
            }
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


@router.post("/venues/", status_code=201)
def create_venue(data: VenueInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT VenueID FROM Venues
            WHERE VenueName = ? AND City = ? AND Country = ?
        """, data.venue_name.strip(), data.city.strip(), data.country.strip())
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A venue with this name already exists in this city.")

        cursor.execute("""
            INSERT INTO Venues (VenueName, Address, City, Country, Capacity, Description)
            OUTPUT INSERTED.VenueID
            VALUES (?, ?, ?, ?, ?, ?)
        """, data.venue_name.strip(), data.address.strip(), data.city.strip(),
            data.country.strip(), data.capacity, data.description)
        venue_id = cursor.fetchone()[0]
        connection.commit()
        return {"venue_id": venue_id, "message": "Venue created."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.put("/venues/{venue_id}")
def update_venue(venue_id: int, data: VenueInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT VenueID FROM Venues
            WHERE VenueName = ? AND City = ? AND Country = ? AND VenueID <> ?
        """, data.venue_name.strip(), data.city.strip(), data.country.strip(), venue_id)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A venue with this name already exists in this city.")
        cursor.execute("""
            SELECT COALESCE(MAX(EditionTotals.TotalQuantity), 0)
            FROM (
                SELECT SUM(ETT.TotalQuantity) AS TotalQuantity
                FROM FestivalEditions FE
                INNER JOIN EditionTicketTypes ETT ON ETT.EditionID = FE.EditionID
                WHERE FE.VenueID = ?
                GROUP BY FE.EditionID
            ) EditionTotals
        """, venue_id)
        largest_edition_quantity = cursor.fetchone()[0]
        if data.capacity < largest_edition_quantity:
            raise HTTPException(
                status_code=409,
                detail=f"Venue capacity cannot be lower than an edition's ticket quantity ({largest_edition_quantity}).",
            )
        cursor.execute("""
            UPDATE Venues SET VenueName = ?, Address = ?, City = ?, Country = ?,
                Capacity = ?, Description = ? WHERE VenueID = ?
        """, data.venue_name.strip(), data.address.strip(), data.city.strip(),
            data.country.strip(), data.capacity, data.description, venue_id)
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Venue not found.")
        connection.commit()
        return {"message": "Venue updated."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.post("/festivals/{festival_id}/editions", status_code=201)
def create_edition(festival_id: int, data: EditionInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    if data.start_date.year != data.edition_year:
        raise HTTPException(status_code=400, detail="Edition year must match the start date year.")
    if data.end_date < data.start_date:
        raise HTTPException(status_code=400, detail="The end date must be on or after the start date.")
    if (data.end_date - data.start_date).days + 1 > MAX_EDITION_DAYS:
        raise HTTPException(status_code=400, detail=f"An edition cannot be longer than {MAX_EDITION_DAYS} days.")
    connection = get_connection()
    cursor = connection.cursor()
    try:
        today = db_today(cursor)
        if data.start_date < today:
            raise HTTPException(status_code=400, detail="Start date cannot be in the past.")
        cursor.execute("SELECT FestivalID FROM Festivals WHERE FestivalID = ?", festival_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Festival not found.")
        cursor.execute("SELECT VenueID FROM Venues WHERE VenueID = ?", data.venue_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Choose an existing venue.")
        cursor.execute("""
            SELECT EditionID FROM FestivalEditions WHERE FestivalID = ? AND EditionYear = ?
        """, festival_id, data.edition_year)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="This festival already has an edition for that year.")
        cursor.execute("""
            DECLARE @NewEdition TABLE (EditionID INT);

            INSERT INTO FestivalEditions (FestivalID, VenueID, EditionYear, StartDate, EndDate, EditionStatus, CreatedAt)
            OUTPUT INSERTED.EditionID INTO @NewEdition (EditionID)
            VALUES (?, ?, ?, ?, ?, ?, SYSDATETIME());

            SELECT EditionID FROM @NewEdition;
        """, festival_id, data.venue_id, data.edition_year, data.start_date,
            data.end_date, "PLANNED")
        edition_id = None
        while True:
            if cursor.description:
                columns = [column[0] for column in cursor.description]
                if "EditionID" in columns:
                    row = cursor.fetchone()
                    if row:
                        edition_id = row[columns.index("EditionID")]
                        break
            if not cursor.nextset():
                break
        if edition_id is None:
            raise RuntimeError("Festival edition was created without returning its ID.")
        connection.commit()
        return {"edition_id": edition_id, "message": "Festival edition created."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        logger.exception("Festival edition creation failed for festival %s", festival_id)
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.put("/festival-editions/{edition_id}")
def update_edition(edition_id: int, data: EditionInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT FestivalID, VenueID, EditionYear, StartDate, EndDate, EditionStatus
            FROM FestivalEditions WHERE EditionID = ?
        """, edition_id)
        current = cursor.fetchone()
        if current is None:
            raise HTTPException(status_code=404, detail="Festival edition not found.")
        current_values = (current[1], current[2], current[3], current[4], current[5])
        new_values = (data.venue_id, data.edition_year, data.start_date, data.end_date, data.edition_status)
        if current[5] in ("COMPLETED", "CANCELLED"):
            if new_values != current_values:
                raise HTTPException(status_code=400, detail="Completed or cancelled editions are read-only.")
            return {"message": "Festival edition updated."}
        if data.end_date < data.start_date:
            raise HTTPException(status_code=400, detail="The end date must be on or after the start date.")
        allowed_transitions = {
            "PLANNED": {"PLANNED", "ACTIVE", "CANCELLED"},
            "ACTIVE": {"ACTIVE", "CANCELLED"},
        }
        if data.edition_status not in allowed_transitions.get(current[5], set()):
            raise HTTPException(status_code=400, detail="This edition status transition is not allowed.")
        if data.start_date.year != data.edition_year:
            raise HTTPException(status_code=400, detail="Edition year must match the start date year.")
        if (data.end_date - data.start_date).days + 1 > MAX_EDITION_DAYS:
            raise HTTPException(status_code=400, detail=f"An edition cannot be longer than {MAX_EDITION_DAYS} days.")
        today = db_today(cursor)
        if data.start_date != current[3] and data.start_date < today:
            raise HTTPException(status_code=400, detail="Start date cannot be in the past.")
        if data.end_date != current[4] and data.end_date < today:
            raise HTTPException(status_code=400, detail="End date cannot be in the past.")
        cursor.execute("""
            SELECT EditionID FROM FestivalEditions
            WHERE FestivalID = ? AND EditionYear = ? AND EditionID <> ?
        """, current[0], data.edition_year, edition_id)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="This festival already has an edition for that year.")
        cursor.execute("SELECT Capacity FROM Venues WHERE VenueID = ?", data.venue_id)
        new_venue = cursor.fetchone()
        if new_venue is None:
            raise HTTPException(status_code=400, detail="Choose an existing venue.")
        if data.venue_id != current[1]:
            cursor.execute("""
                SELECT COALESCE(SUM(TotalQuantity), 0),
                    COALESCE(SUM(SoldQuantity + ReservedQuantity), 0)
                FROM EditionTicketTypes WHERE EditionID = ?
            """, edition_id)
            ticket_totals = cursor.fetchone()
            if ticket_totals[1] > 0:
                raise HTTPException(status_code=409, detail="The venue cannot be changed after tickets have been sold or reserved.")
            if ticket_totals[0] > new_venue[0]:
                raise HTTPException(status_code=400, detail=f"Total ticket quantity exceeds the venue capacity ({ticket_totals[0]} of {new_venue[0]}).")
        cursor.execute("""
            SELECT TOP (1) 1 FROM FestivalDays
            WHERE EditionID = ? AND (FestivalDate < ? OR FestivalDate > ?)
        """, edition_id, data.start_date, data.end_date)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="Update or remove festival days outside the new date range first.")
        cursor.execute("""
            SELECT TOP (1) 1 FROM EditionStages ES
            JOIN Stages S ON S.StageID = ES.StageID
            WHERE ES.EditionID = ? AND S.VenueID <> ?
        """, edition_id, data.venue_id)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="This edition has stages from another venue. Remove those assignments first.")
        cursor.execute("""
            UPDATE FestivalEditions SET VenueID = ?, EditionYear = ?, StartDate = ?,
                EndDate = ?, EditionStatus = ? WHERE EditionID = ?
        """, data.venue_id, data.edition_year, data.start_date, data.end_date,
            data.edition_status, edition_id)
        if data.edition_status == "CANCELLED":
            cursor.execute("UPDATE EditionTicketTypes SET IsAvailable = 0 WHERE EditionID = ?", edition_id)
        connection.commit()
        return {"message": "Festival edition updated."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.get("/festival-editions/{edition_id}/days")
def get_festival_days(edition_id: int):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT FestivalDayID, EditionID, FestivalDate, DayDescription
            FROM FestivalDays WHERE EditionID = ? ORDER BY FestivalDate
        """, edition_id)
        return [
            {"festival_day_id": row[0], "edition_id": row[1], "festival_date": row[2], "day_description": row[3]}
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


def _validate_festival_day(cursor, edition_id: int, festival_date: date,
                           excluded_day_id: int | None = None,
                           allow_existing_past: bool = False):
    cursor.execute(f"""
        SELECT FE.StartDate, FE.EndDate
        FROM FestivalEditions FE
        WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}
    """, edition_id)
    edition = cursor.fetchone()
    if edition is None:
        cursor.execute("SELECT EditionID FROM FestivalEditions WHERE EditionID = ?", edition_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Festival edition not found.")
        raise HTTPException(status_code=400, detail="Festival edition is not open.")
    if festival_date < db_today(cursor) and not allow_existing_past:
        raise HTTPException(status_code=400, detail="Festival date cannot be in the past.")
    if festival_date < edition[0] or festival_date > edition[1]:
        raise HTTPException(status_code=400, detail="Festival day must fall within the edition dates.")
    cursor.execute("""
        SELECT FestivalDayID FROM FestivalDays
        WHERE EditionID = ? AND FestivalDate = ? AND FestivalDayID <> COALESCE(?, -1)
    """, edition_id, festival_date, excluded_day_id)
    if cursor.fetchone():
        raise HTTPException(status_code=409, detail="A festival day already exists for this date.")


@router.post("/festival-editions/{edition_id}/days", status_code=201)
def create_festival_day(edition_id: int, data: FestivalDayInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        _validate_festival_day(cursor, edition_id, data.festival_date)
        cursor.execute("""
            INSERT INTO FestivalDays (EditionID, FestivalDate, DayDescription)
            OUTPUT INSERTED.FestivalDayID
            VALUES (?, ?, ?)
        """, edition_id, data.festival_date, data.day_description)
        day_id = cursor.fetchone()[0]
        connection.commit()
        return {"festival_day_id": day_id, "message": "Festival day created."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.put("/festival-days/{festival_day_id}")
def update_festival_day(festival_day_id: int, data: FestivalDayInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT EditionID, FestivalDate FROM FestivalDays WHERE FestivalDayID = ?", festival_day_id)
        current = cursor.fetchone()
        if current is None:
            raise HTTPException(status_code=404, detail="Festival day not found.")
        _validate_festival_day(
            cursor, current[0], data.festival_date, festival_day_id,
            allow_existing_past=data.festival_date == current[1],
        )
        cursor.execute("""
            UPDATE FestivalDays SET FestivalDate = ?, DayDescription = ? WHERE FestivalDayID = ?
        """, data.festival_date, data.day_description, festival_day_id)
        cursor.execute("""
            UPDATE Performances
            SET StartTime = DATEADD(day, DATEDIFF(day, CAST(StartTime AS date), ?), StartTime),
                EndTime = DATEADD(day, DATEDIFF(day, CAST(EndTime AS date), ?), EndTime)
            WHERE FestivalDayID = ?
        """, data.festival_date, data.festival_date, festival_day_id)
        connection.commit()
        return {"message": "Festival day updated."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.get("/venues/{venue_id}/stages")
def get_venue_stages(venue_id: int):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT StageID, VenueID, StageName, Capacity, Description
            FROM Stages WHERE VenueID = ? ORDER BY StageName
        """, venue_id)
        return [
            {"stage_id": row[0], "venue_id": row[1], "stage_name": row[2], "capacity": row[3], "description": row[4]}
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


@router.post("/venues/{venue_id}/stages", status_code=201)
def create_stage(venue_id: int, data: StageInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT VenueID FROM Venues WHERE VenueID = ?", venue_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Venue not found.")
        cursor.execute("SELECT StageID FROM Stages WHERE VenueID = ? AND StageName = ?", venue_id, data.stage_name.strip())
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A stage with this name already exists at the venue.")
        cursor.execute("""
            INSERT INTO Stages (VenueID, StageName, Capacity, Description)
            OUTPUT INSERTED.StageID
            VALUES (?, ?, ?, ?)
        """, venue_id, data.stage_name.strip(), data.capacity, data.description)
        stage_id = cursor.fetchone()[0]
        connection.commit()
        return {"stage_id": stage_id, "message": "Stage created."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.put("/stages/{stage_id}")
def update_stage(stage_id: int, data: StageInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT VenueID FROM Stages WHERE StageID = ?", stage_id)
        current = cursor.fetchone()
        if current is None:
            raise HTTPException(status_code=404, detail="Stage not found.")
        cursor.execute("SELECT StageID FROM Stages WHERE VenueID = ? AND StageName = ? AND StageID <> ?", current[0], data.stage_name.strip(), stage_id)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A stage with this name already exists at the venue.")
        cursor.execute("UPDATE Stages SET StageName = ?, Capacity = ?, Description = ? WHERE StageID = ?",
            data.stage_name.strip(), data.capacity, data.description, stage_id)
        connection.commit()
        return {"message": "Stage updated."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.get("/festival-editions/{edition_id}/stages")
def get_edition_stages(edition_id: int):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("""
            SELECT S.StageID, S.VenueID, S.StageName, S.Capacity, S.Description
            FROM EditionStages ES
            JOIN Stages S ON S.StageID = ES.StageID
            WHERE ES.EditionID = ? ORDER BY S.StageName
        """, edition_id)
        return [
            {"stage_id": row[0], "venue_id": row[1], "stage_name": row[2], "capacity": row[3], "description": row[4]}
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


@router.post("/festival-editions/{edition_id}/stages/new", status_code=201)
def create_edition_stage(edition_id: int, data: StageInput, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute(f"""
            SELECT FE.VenueID FROM FestivalEditions FE
            WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}
        """, edition_id)
        edition = cursor.fetchone()
        if edition is None:
            cursor.execute("SELECT EditionID FROM FestivalEditions WHERE EditionID = ?", edition_id)
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Festival edition not found.")
            raise HTTPException(status_code=400, detail="Festival edition is not open.")
        venue_id = edition[0]
        cursor.execute("SELECT StageID FROM Stages WHERE VenueID = ? AND StageName = ?", venue_id, data.stage_name.strip())
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A stage with this name already exists at the venue.")
        cursor.execute("""
            INSERT INTO Stages (VenueID, StageName, Capacity, Description)
            OUTPUT INSERTED.StageID
            VALUES (?, ?, ?, ?)
        """, venue_id, data.stage_name.strip(), data.capacity, data.description)
        stage_id = cursor.fetchone()[0]
        cursor.execute("INSERT INTO EditionStages (EditionID, StageID) VALUES (?, ?)", edition_id, stage_id)
        connection.commit()
        return {"stage_id": stage_id, "message": "Stage created and added to this edition."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.post("/festival-editions/{edition_id}/stages", status_code=201)
def assign_stage(edition_id: int, stage_id: int, current_user: dict = Depends(get_current_user)):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute(f"SELECT EditionID FROM FestivalEditions FE WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}", edition_id)
        if cursor.fetchone() is None:
            cursor.execute("SELECT EditionID FROM FestivalEditions WHERE EditionID = ?", edition_id)
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Festival edition not found.")
            raise HTTPException(status_code=400, detail="Festival edition is not open.")
        cursor.execute("""
            SELECT FE.VenueID, S.VenueID
            FROM FestivalEditions FE CROSS JOIN Stages S
            WHERE FE.EditionID = ? AND S.StageID = ?
        """, edition_id, stage_id)
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Festival edition or stage not found.")
        if row[0] != row[1]:
            raise HTTPException(status_code=400, detail="The stage must belong to the edition's venue.")
        cursor.execute("SELECT 1 FROM EditionStages WHERE EditionID = ? AND StageID = ?", edition_id, stage_id)
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="This stage is already assigned to the edition.")
        cursor.execute("INSERT INTO EditionStages (EditionID, StageID) VALUES (?, ?)", edition_id, stage_id)
        connection.commit()
        return {"message": "Stage assigned to festival edition."}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()
