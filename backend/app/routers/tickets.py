from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from datetime import datetime, time
from decimal import Decimal
from app.database import get_connection
from app.security import get_current_user
from app.services.reservations import expire_reservations
from app.rules import OPEN_EDITION_SQL, db_now
from app.db_errors import db_message

router = APIRouter(prefix="/tickets", tags=["Ticket Management"])


# REQUEST MODELS

class TicketTypeCreate(BaseModel):
    type_name: str = Field(min_length=2, max_length=100)
    description: str | None = None


class TicketTypeUpdate(TicketTypeCreate):
    pass


class EditionTicketTypeCreate(BaseModel):
    edition_id: int
    ticket_type_id: int
    price: Decimal = Field(gt=0)
    total_quantity: int = Field(gt=0)
    sales_start_date: datetime
    sales_end_date: datetime
    is_available: bool = True


class EditionTicketTypeUpdate(BaseModel):
    price: Decimal | None = Field(default=None, gt=0)
    total_quantity: int | None = Field(default=None, gt=0)
    is_available: bool | None = None
    sales_start_date: datetime | None = None
    sales_end_date: datetime | None = None


def require_admin(current_user):
    if current_user.get("role_id") != 1:
        raise HTTPException(status_code=403, detail="Admin access required")


# 1. GET ALL TICKET TYPES

@router.get("/types")
def get_ticket_types():
    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT TicketTypeID, TypeName, Description
            FROM TicketTypes
            ORDER BY TicketTypeID
        """)

        rows = cursor.fetchall()

        return [
            {
                "ticket_type_id": row[0],
                "type_name": row[1],
                "description": row[2]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 2. GET TICKET TYPES FOR FESTIVAL EDITION

@router.get("/editions/{edition_id}")
def get_edition_ticket_types(edition_id: int):
    connection = get_connection()
    cursor = connection.cursor()

    try:
        expire_reservations(cursor)

        cursor.execute(f"""
            SELECT
                ETT.EditionTicketTypeID,
                ETT.EditionID,
                TT.TicketTypeID,
                TT.TypeName,
                TT.Description,
                ETT.Price,
                ETT.TotalQuantity,
                ETT.ReservedQuantity,
                ETT.SoldQuantity,
                ETT.SalesStartDate,
                ETT.SalesEndDate,
                ETT.IsAvailable,
                ETT.TotalQuantity - ETT.ReservedQuantity - ETT.SoldQuantity AS AvailableQuantity,
                FE.EditionStatus,
                FE.StartDate,
                FE.EndDate,
                CASE WHEN ETT.IsAvailable = 1
                    AND SYSDATETIME() BETWEEN ETT.SalesStartDate AND ETT.SalesEndDate
                    AND ETT.TotalQuantity - ETT.ReservedQuantity - ETT.SoldQuantity > 0
                    THEN 1 ELSE 0 END AS SalesOpen
            FROM EditionTicketTypes ETT
            INNER JOIN TicketTypes TT
                ON ETT.TicketTypeID = TT.TicketTypeID
            INNER JOIN FestivalEditions FE ON FE.EditionID = ETT.EditionID
            WHERE ETT.EditionID = ? AND {OPEN_EDITION_SQL}
            ORDER BY ETT.Price
        """, edition_id)

        rows = cursor.fetchall()

        return [
            {
                "edition_ticket_type_id": row[0],
                "edition_id": row[1],
                "ticket_type_id": row[2],
                "type_name": row[3],
                "description": row[4],
                "price": float(row[5]),
                "total_quantity": row[6],
                "reserved_quantity": row[7],
                "sold_quantity": row[8],
                "sales_start_date": row[9],
                "sales_end_date": row[10],
                "is_available": bool(row[11]),
                "available_quantity": row[12],
                "edition_status": row[13],
                "edition_start_date": row[14],
                "edition_end_date": row[15],
                "sales_open": bool(row[16]),
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


@router.get("/editions/{edition_id}/manage")
def get_edition_ticket_types_for_management(
    edition_id: int,
    current_user: dict = Depends(get_current_user),
):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        expire_reservations(cursor)
        cursor.execute("""
            SELECT ETT.EditionTicketTypeID, ETT.EditionID, TT.TicketTypeID,
                TT.TypeName, TT.Description, ETT.Price, ETT.TotalQuantity,
                ETT.ReservedQuantity, ETT.SoldQuantity, ETT.SalesStartDate,
                ETT.SalesEndDate, ETT.IsAvailable,
                ETT.TotalQuantity - ETT.ReservedQuantity - ETT.SoldQuantity
            FROM EditionTicketTypes ETT
            INNER JOIN TicketTypes TT ON TT.TicketTypeID = ETT.TicketTypeID
            WHERE ETT.EditionID = ?
            ORDER BY ETT.Price
        """, edition_id)
        return [
            {
                "edition_ticket_type_id": row[0], "edition_id": row[1],
                "ticket_type_id": row[2], "type_name": row[3],
                "description": row[4], "price": float(row[5]),
                "total_quantity": row[6], "reserved_quantity": row[7],
                "sold_quantity": row[8], "sales_start_date": row[9],
                "sales_end_date": row[10], "is_available": bool(row[11]),
                "available_quantity": row[12],
            }
            for row in cursor.fetchall()
        ]
    finally:
        cursor.close()
        connection.close()


# 3. ADMIN - CREATE TICKET TYPE

@router.post("/types")
def create_ticket_type(
    data: TicketTypeCreate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("SELECT TicketTypeID FROM TicketTypes WHERE TypeName = ?", data.type_name.strip())
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A ticket type with this name already exists")
        cursor.execute("""
            INSERT INTO TicketTypes (TypeName, Description)
            VALUES (?, ?)
        """, data.type_name.strip(), data.description)

        connection.commit()

        return {"message": "Ticket type created successfully"}

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


@router.put("/types/{ticket_type_id}")
def update_ticket_type(
    ticket_type_id: int,
    data: TicketTypeUpdate,
    current_user: dict = Depends(get_current_user),
):
    require_admin(current_user)
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT TicketTypeID FROM TicketTypes WHERE TicketTypeID = ?", ticket_type_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Ticket type not found")
        cursor.execute(
            "SELECT TicketTypeID FROM TicketTypes WHERE TypeName = ? AND TicketTypeID <> ?",
            data.type_name.strip(), ticket_type_id,
        )
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="A ticket type with this name already exists")
        cursor.execute(
            "UPDATE TicketTypes SET TypeName = ?, Description = ? WHERE TicketTypeID = ?",
            data.type_name.strip(), data.description, ticket_type_id,
        )
        connection.commit()
        return {"message": "Ticket type updated successfully"}
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


# 4. ADMIN - ADD TICKET TYPE TO FESTIVAL EDITION

@router.post("/editions")
def create_edition_ticket_type(
    data: EditionTicketTypeCreate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    if data.sales_end_date <= data.sales_start_date:
        raise HTTPException(
            status_code=400,
            detail="Sales end date must be after sales start date"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(f"""
            SELECT FE.EndDate, V.Capacity
            FROM FestivalEditions FE
            INNER JOIN Venues V ON V.VenueID = FE.VenueID
            WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}
        """, data.edition_id)
        edition = cursor.fetchone()
        if edition is None:
            cursor.execute("SELECT EditionID FROM FestivalEditions WHERE EditionID = ?", data.edition_id)
            if cursor.fetchone() is None:
                raise HTTPException(status_code=404, detail="Festival edition not found")
            raise HTTPException(status_code=400, detail="Festival edition is not open")
        now = db_now(cursor)
        if data.sales_start_date < now:
            raise HTTPException(status_code=400, detail="Sales start date cannot be in the past.")
        if data.sales_end_date <= now:
            raise HTTPException(status_code=400, detail="Sales end date must be in the future.")
        if data.sales_end_date > datetime.combine(edition[0], time(23, 59, 59)):
            raise HTTPException(status_code=400, detail="Sales end date must be on or before the edition end date.")
        cursor.execute("SELECT COALESCE(SUM(TotalQuantity), 0) FROM EditionTicketTypes WHERE EditionID = ?", data.edition_id)
        current_total = cursor.fetchone()[0]
        if current_total + data.total_quantity > edition[1]:
            raise HTTPException(status_code=400, detail=f"Total ticket quantity exceeds the venue capacity ({current_total + data.total_quantity} of {edition[1]}).")
        cursor.execute("SELECT TicketTypeID FROM TicketTypes WHERE TicketTypeID = ?", data.ticket_type_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Choose an existing ticket type")
        cursor.execute(
            "SELECT EditionTicketTypeID FROM EditionTicketTypes WHERE EditionID = ? AND TicketTypeID = ?",
            data.edition_id,
            data.ticket_type_id,
        )
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="This ticket type is already configured for the edition")
        cursor.execute("""
            INSERT INTO EditionTicketTypes (
                EditionID,
                TicketTypeID,
                Price,
                TotalQuantity,
                ReservedQuantity,
                SoldQuantity,
                SalesStartDate,
                SalesEndDate,
                IsAvailable
            )
            VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?)
        """,
            data.edition_id,
            data.ticket_type_id,
            data.price,
            data.total_quantity,
            data.sales_start_date,
            data.sales_end_date,
            data.is_available
        )

        connection.commit()

        return {
            "message": "Ticket type assigned to festival edition successfully"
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


# 5. ADMIN - UPDATE EDITION TICKET TYPE

@router.put("/editions/{edition_ticket_type_id}")
def update_edition_ticket_type(
    edition_ticket_type_id: int,
    data: EditionTicketTypeUpdate,
    current_user: dict = Depends(get_current_user)
):
    require_admin(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT ETT.TotalQuantity, ETT.ReservedQuantity, ETT.SoldQuantity,
                ETT.SalesStartDate, ETT.SalesEndDate, ETT.EditionID,
                FE.EndDate, V.Capacity
            FROM EditionTicketTypes ETT
            INNER JOIN FestivalEditions FE ON FE.EditionID = ETT.EditionID
            INNER JOIN Venues V ON V.VenueID = FE.VenueID
            WHERE ETT.EditionTicketTypeID = ?
        """, edition_ticket_type_id)

        current = cursor.fetchone()

        if current is None:
            raise HTTPException(status_code=404, detail="Ticket type not found")
        cursor.execute(f"SELECT FE.EditionID FROM FestivalEditions FE WHERE FE.EditionID = ? AND {OPEN_EDITION_SQL}", current[5])
        if cursor.fetchone() is None:
            raise HTTPException(status_code=400, detail="Festival edition is not open")

        new_total = (
            data.total_quantity
            if data.total_quantity is not None
            else current[0]
        )

        if new_total < current[1] + current[2]:
            raise HTTPException(
                status_code=400,
                detail="Total quantity cannot be lower than reserved and sold quantity"
            )

        new_sales_start = data.sales_start_date or current[3]
        new_sales_end = data.sales_end_date or current[4]
        if new_sales_end <= new_sales_start:
            raise HTTPException(
                status_code=400,
                detail="Sales end date must be after sales start date",
            )
        now = db_now(cursor)
        if data.sales_start_date is not None and new_sales_start < now and new_sales_start != current[3]:
            raise HTTPException(status_code=400, detail="Sales start date cannot be in the past.")
        if new_sales_end <= now:
            raise HTTPException(status_code=400, detail="Sales end date must be in the future.")
        if new_sales_end > datetime.combine(current[6], time(23, 59, 59)):
            raise HTTPException(status_code=400, detail="Sales end date must be on or before the edition end date.")
        cursor.execute("""
            SELECT COALESCE(SUM(TotalQuantity), 0)
            FROM EditionTicketTypes
            WHERE EditionID = ? AND EditionTicketTypeID <> ?
        """, current[5], edition_ticket_type_id)
        other_total = cursor.fetchone()[0]
        if other_total + new_total > current[7]:
            raise HTTPException(status_code=400, detail=f"Total ticket quantity exceeds the venue capacity ({other_total + new_total} of {current[7]}).")

        cursor.execute("""
            UPDATE EditionTicketTypes
            SET
                Price = COALESCE(?, Price),
                TotalQuantity = ?,
                IsAvailable = COALESCE(?, IsAvailable),
                SalesStartDate = ?,
                SalesEndDate = ?
            WHERE EditionTicketTypeID = ?
        """,
            data.price,
            new_total,
            data.is_available,
            new_sales_start,
            new_sales_end,
            edition_ticket_type_id
        )

        connection.commit()

        return {"message": "Ticket information updated successfully"}

    except HTTPException:
        connection.rollback()
        raise

    except Exception as error:
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))

    finally:
        cursor.close()
        connection.close()


# 6. GET AVAILABLE TICKETS

@router.get("/available/{edition_id}")
def get_available_tickets(edition_id: int):
    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            EXEC sp_GetAvailableTickets @EditionID = ?
        """, edition_id)

        while cursor.description is None:
            if not cursor.nextset():
                return []

        columns = [column[0] for column in cursor.description]
        rows = cursor.fetchall()

        return [
            dict(zip(columns, row))
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()
