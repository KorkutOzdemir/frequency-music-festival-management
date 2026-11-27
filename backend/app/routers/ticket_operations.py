from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from app.database import get_connection
from app.security import get_current_user
from app.db_errors import db_message

router = APIRouter(
    prefix="/tickets",
    tags=["Ticket Generation & Check-in"]
)


def get_user_id(current_user):
    user_id = current_user.get("user_id", current_user.get("sub"))

    if user_id is None:
        raise HTTPException(status_code=401, detail="Invalid user information")

    return int(user_id)


def get_customer_id(cursor, user_id):
    cursor.execute("""
        SELECT CustomerID
        FROM Customers
        WHERE UserID = ?
    """, user_id)

    row = cursor.fetchone()

    if row is None:
        raise HTTPException(status_code=403, detail="Customer account required")

    return row[0]


# 1. GENERATE TICKETS FOR A PAID ORDER

@router.post("/generate/{order_id}")
def generate_tickets(
    order_id: int,
    current_user: dict = Depends(get_current_user)
):
    user_id = get_user_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT CustomerID, OrderStatus
            FROM SalesOrders
            WHERE OrderID = ?
        """, order_id)

        order = cursor.fetchone()

        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")

        is_admin = current_user.get("role_id") == 1

        if not is_admin:
            customer_id = get_customer_id(cursor, user_id)

            if order[0] != customer_id:
                raise HTTPException(status_code=403, detail="Access denied")

        cursor.execute("""
            SELECT COUNT(*)
            FROM Payments
            WHERE OrderID = ?
              AND PaymentStatus = 'SUCCESSFUL'
        """, order_id)

        if cursor.fetchone()[0] == 0:
            raise HTTPException(
                status_code=400,
                detail="A successful payment is required"
            )

        cursor.execute("""
            SELECT COUNT(*)
            FROM Tickets T
            INNER JOIN OrderItems OI
                ON T.OrderItemID = OI.OrderItemID
            WHERE OI.OrderID = ?
        """, order_id)

        if cursor.fetchone()[0] > 0:
            raise HTTPException(
                status_code=409,
                detail="Tickets have already been generated for this order"
            )

        cursor.execute("""
            EXEC sp_GenerateTickets @OrderID = ?
        """, order_id)

        while cursor.nextset():
            pass

        connection.commit()

        cursor.execute("""
            SELECT
                T.TicketID,
                T.TicketCode,
                T.TicketStatus,
                T.IssuedAt
            FROM Tickets T
            INNER JOIN OrderItems OI
                ON T.OrderItemID = OI.OrderItemID
            WHERE OI.OrderID = ?
        """, order_id)

        rows = cursor.fetchall()

        return {
            "message": "Tickets generated successfully",
            "order_id": order_id,
            "tickets": [
                {
                    "ticket_id": row[0],
                    "ticket_code": row[1],
                    "status": row[2],
                    "issued_at": row[3]
                }
                for row in rows
            ]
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


# 2. GET CUSTOMER TICKETS

@router.get("/my")
def get_my_tickets(
    current_user: dict = Depends(get_current_user)
):
    user_id = get_user_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        customer_id = get_customer_id(cursor, user_id)

        cursor.execute("""
            SELECT
                T.TicketID,
                T.TicketCode,
                T.TicketStatus,
                T.IssuedAt,
                T.CheckedInAt,
                SO.OrderID,
                TT.TypeName,
                F.FestivalName,
                FE.EditionID,
                FE.EditionStatus,
                FE.StartDate,
                FE.EndDate,
                CASE WHEN FE.EndDate < CAST(SYSDATETIME() AS DATE)
                    OR FE.EditionStatus IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END AS IsExpired
            FROM Tickets T
            INNER JOIN OrderItems OI
                ON T.OrderItemID = OI.OrderItemID
            INNER JOIN SalesOrders SO
                ON OI.OrderID = SO.OrderID
            INNER JOIN EditionTicketTypes ETT
                ON OI.EditionTicketTypeID = ETT.EditionTicketTypeID
            INNER JOIN TicketTypes TT
                ON ETT.TicketTypeID = TT.TicketTypeID
            INNER JOIN FestivalEditions FE
                ON ETT.EditionID = FE.EditionID
            INNER JOIN Festivals F
                ON FE.FestivalID = F.FestivalID
            WHERE SO.CustomerID = ?
            ORDER BY T.IssuedAt DESC
        """, customer_id)

        rows = cursor.fetchall()

        return [
            {
                "ticket_id": row[0],
                "ticket_code": row[1],
                "status": row[2],
                "issued_at": row[3],
                "checked_in_at": row[4],
                "order_id": row[5],
                "ticket_type": row[6],
                "festival_name": row[7],
                "edition_id": row[8],
                "edition_status": row[9],
                "edition_start_date": row[10],
                "edition_end_date": row[11],
                "is_expired": bool(row[12])
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 3. GET TICKET DETAILS

@router.get("/code/{ticket_code}")
def get_ticket_details(
    ticket_code: str,
    current_user: dict = Depends(get_current_user)
):
    user_id = get_user_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        customer_id = get_customer_id(cursor, user_id)

        cursor.execute("""
            SELECT
                T.TicketID,
                T.TicketCode,
                T.TicketStatus,
                T.IssuedAt,
                T.CheckedInAt,
                SO.OrderID,
                TT.TypeName,
                F.FestivalName,
                FE.EditionID,
                FE.EditionStatus,
                FE.StartDate,
                FE.EndDate,
                CASE WHEN FE.EndDate < CAST(SYSDATETIME() AS DATE)
                    OR FE.EditionStatus IN ('COMPLETED', 'CANCELLED') THEN 1 ELSE 0 END AS IsExpired
            FROM Tickets T
            INNER JOIN OrderItems OI
                ON T.OrderItemID = OI.OrderItemID
            INNER JOIN SalesOrders SO
                ON OI.OrderID = SO.OrderID
            INNER JOIN EditionTicketTypes ETT
                ON OI.EditionTicketTypeID = ETT.EditionTicketTypeID
            INNER JOIN TicketTypes TT
                ON ETT.TicketTypeID = TT.TicketTypeID
            INNER JOIN FestivalEditions FE
                ON ETT.EditionID = FE.EditionID
            INNER JOIN Festivals F
                ON FE.FestivalID = F.FestivalID
            WHERE T.TicketCode = ?
              AND SO.CustomerID = ?
        """, ticket_code, customer_id)

        row = cursor.fetchone()

        if row is None:
            raise HTTPException(status_code=404, detail="Ticket not found")

        return {
            "ticket_id": row[0],
            "ticket_code": row[1],
            "status": row[2],
            "issued_at": row[3],
            "checked_in_at": row[4],
            "order_id": row[5],
            "ticket_type": row[6],
            "festival_name": row[7],
            "edition_id": row[8],
            "edition_status": row[9],
            "edition_start_date": row[10],
            "edition_end_date": row[11],
            "is_expired": bool(row[12])
        }

    finally:
        cursor.close()
        connection.close()


# 4. STAFF CHECK-IN

@router.post("/check-in/{ticket_code}")
def check_in_ticket(
    ticket_code: str,
    current_user: dict = Depends(get_current_user)
):
    user_id = get_user_id(current_user)

    if current_user.get("role_id") != 3:
        raise HTTPException(
            status_code=403,
            detail="Only festival staff can check in tickets"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT StaffID
            FROM Staff
            WHERE UserID = ?
              AND EmploymentStatus = 'ACTIVE'
        """, user_id)

        staff = cursor.fetchone()

        if staff is None:
            raise HTTPException(
                status_code=403,
                detail="Active staff record not found"
            )

        staff_id = staff[0]

        cursor.execute("""
            EXEC sp_CheckInTicket
                @TicketCode = ?,
                @StaffID = ?
        """, ticket_code, staff_id)

        while cursor.nextset():
            pass

        connection.commit()

        return {
            "message": "Ticket check-in completed successfully",
            "ticket_code": ticket_code,
            "staff_id": staff_id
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
