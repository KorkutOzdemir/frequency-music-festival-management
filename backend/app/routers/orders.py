from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field

from app.database import get_connection
from app.security import get_current_user
from app.services.reservations import expire_reservations
from app.db_errors import db_message


router = APIRouter(
    prefix="/orders",
    tags=["Reservation & Order Management"]
)


# REQUEST MODELS

class ReservationItemCreate(BaseModel):
    edition_ticket_type_id: int
    quantity: int = Field(gt=0)


class ReservationCreate(BaseModel):
    items: list[ReservationItemCreate]


class OrderCreate(BaseModel):
    reservation_id: int


# HELPER FUNCTIONS

def get_customer_id(current_user):
    user_id = current_user.get("user_id", current_user.get("sub"))

    if user_id is None:
        raise HTTPException(
            status_code=401,
            detail="User ID not found"
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT CustomerID
            FROM Customers
            WHERE UserID = ?
        """, int(user_id))

        customer = cursor.fetchone()

        if customer is None:
            raise HTTPException(
                status_code=403,
                detail="Customer account required"
            )

        return customer[0]

    finally:
        cursor.close()
        connection.close()


def is_admin(current_user):
    return int(current_user.get("role_id", 0)) == 1


# 1. CREATE RESERVATION

@router.post("/reservations")
def create_reservation(
    reservation: ReservationCreate,
    current_user=Depends(get_current_user)
):
    customer_id = get_customer_id(current_user)

    if not reservation.items:
        raise HTTPException(
            status_code=400,
            detail="Reservation must contain at least one item."
        )

    connection = get_connection()
    cursor = connection.cursor()

    try:
        expire_reservations(cursor)

        placeholders = ", ".join(
            ["(?, ?)"] * len(reservation.items)
        )

        sql = f"""
            DECLARE @Items dbo.ReservationItemInput;

            INSERT INTO @Items
                (EditionTicketTypeID, Quantity)
            VALUES {placeholders};

            DECLARE @ReservationID INT;

            EXEC dbo.sp_CreateMultiItemReservation
                @CustomerID = ?,
                @Items = @Items,
                @ReservationID = @ReservationID OUTPUT;
        """

        params = []

        for item in reservation.items:
            params.extend([
                item.edition_ticket_type_id,
                item.quantity
            ])

        params.append(customer_id)

        cursor.execute(sql, params)

        result = None

        while True:
            if cursor.description:
                columns = [
                    column[0] for column in cursor.description
                ]

                rows = cursor.fetchall()

                if rows:
                    result = [
                        dict(zip(columns, row))
                        for row in rows
                    ]

            if not cursor.nextset():
                break

        connection.commit()

        return {
            "message": "Reservation created successfully.",
            "reservation": result
        }

    except Exception as e:
        connection.rollback()

        raise HTTPException(
            status_code=400,
            detail=db_message(e)
        )

    finally:
        cursor.close()
        connection.close()


# 2. GET CUSTOMER RESERVATIONS

@router.get("/reservations")
def get_customer_reservations(
    current_user: dict = Depends(get_current_user)
):
    customer_id = get_customer_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        expire_reservations(cursor)

        cursor.execute("""
            SELECT
                ReservationID,
                ReservationDate,
                ExpirationDate,
                ReservationStatus
            FROM Reservations
            WHERE CustomerID = ?
            ORDER BY ReservationDate DESC
        """, customer_id)

        rows = cursor.fetchall()

        return [
            {
                "reservation_id": row[0],
                "reservation_date": row[1],
                "expiration_date": row[2],
                "status": row[3]
            }
            for row in rows
        ]

    finally:
        cursor.close()
        connection.close()


# 3. CANCEL RESERVATION

@router.delete("/reservations/{reservation_id}")
def cancel_reservation(
    reservation_id: int,
    current_user=Depends(get_current_user)
):
    customer_id = get_customer_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        expire_reservations(cursor)

        cursor.execute("""
            SELECT ReservationID
            FROM Reservations
            WHERE ReservationID = ?
              AND CustomerID = ?
        """, reservation_id, customer_id)

        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=404,
                detail="Reservation not found."
            )

        cursor.execute("""
            EXEC dbo.sp_CancelReservation
                @ReservationID = ?
        """, reservation_id)

        connection.commit()

        return {
            "message": "Reservation cancelled successfully.",
            "reservation_id": reservation_id,
            "status": "CANCELLED"
        }

    except HTTPException:
        connection.rollback()
        raise

    except Exception as e:
        connection.rollback()

        raise HTTPException(
            status_code=400,
            detail=db_message(e)
        )

    finally:
        cursor.close()
        connection.close()


# 4. CREATE ORDER FROM RESERVATION

@router.post("/")
def create_order(
    order: OrderCreate,
    current_user=Depends(get_current_user)
):
    customer_id = get_customer_id(current_user)

    connection = get_connection()
    cursor = connection.cursor()

    try:
        expire_reservations(cursor)

        cursor.execute("""
            SELECT ReservationID
            FROM Reservations
            WHERE ReservationID = ?
              AND CustomerID = ?
        """, order.reservation_id, customer_id)

        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=404,
                detail="Reservation not found."
            )

        cursor.execute("""
            DECLARE @NewOrderID INT;

            EXEC dbo.sp_CreateOrder
                @ReservationID = ?,
                @DiscountAmount = 0,
                @OrderID = @NewOrderID OUTPUT;

            SELECT @NewOrderID AS OrderID;
        """, order.reservation_id)

        result = None

        while True:
            if cursor.description:
                columns = [
                    column[0] for column in cursor.description
                ]

                rows = cursor.fetchall()

                if rows and "OrderID" in columns:
                    result = [
                        dict(zip(columns, row))
                        for row in rows
                    ]

            if not cursor.nextset():
                break

        if not result:
            raise Exception("Order could not be created.")

        cursor.execute("SELECT ExpirationDate FROM Reservations WHERE ReservationID = ?", order.reservation_id)
        reservation = cursor.fetchone()
        if reservation is not None:
            result[-1]["expiration_date"] = reservation[0]

        connection.commit()

        return {
            "message": "Order created successfully.",
            "order": result[-1]
        }

    except HTTPException:
        connection.rollback()
        raise

    except Exception as e:
        connection.rollback()

        raise HTTPException(
            status_code=400,
            detail=db_message(e)
        )

    finally:
        cursor.close()
        connection.close()


# 5. CANCEL A PENDING ORDER

@router.delete("/{order_id}")
def cancel_order(
    order_id: int,
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            SELECT CustomerID
            FROM SalesOrders
            WHERE OrderID = ?
        """, order_id)
        order = cursor.fetchone()

        if order is None:
            raise HTTPException(status_code=404, detail="Order not found.")

        if not is_admin(current_user):
            customer_id = get_customer_id(current_user)
            if order[0] != customer_id:
                raise HTTPException(status_code=403, detail="Access denied.")

        cursor.execute("EXEC dbo.sp_CancelOrder @OrderID = ?", order_id)

        while cursor.nextset():
            pass

        connection.commit()
        return {
            "message": "Order cancelled successfully.",
            "order_id": order_id,
            "status": "CANCELLED"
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


# 6. GET ORDERS
# Admin sees all orders.
# Customer sees only their own orders.

@router.get("/")
def get_customer_orders(
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()

    try:

        # ADMIN: GET ALL ORDERS

        if is_admin(current_user):

            cursor.execute("""
                SELECT
                    SO.OrderID,
                    SO.OrderDate,
                    SO.Subtotal,
                    SO.DiscountAmount,
                    SO.TotalAmount,
                    SO.OrderStatus,
                    SO.CustomerID,
                    C.FirstName,
                    C.LastName,
                    UA.Email
                FROM SalesOrders SO
                LEFT JOIN Customers C
                    ON SO.CustomerID = C.CustomerID
                LEFT JOIN UserAccounts UA
                    ON C.UserID = UA.UserID
                ORDER BY SO.OrderDate DESC
            """)

            rows = cursor.fetchall()

            return [
                {
                    "order_id": row[0],
                    "order_date": row[1],
                    "subtotal": float(row[2]),
                    "discount_amount": float(row[3]),
                    "total_amount": float(row[4]),
                    "status": row[5],
                    "customer_id": row[6],
                    "first_name": row[7],
                    "last_name": row[8],
                    "email": row[9]
                }
                for row in rows
            ]

        # CUSTOMER: GET ONLY OWN ORDERS

        customer_id = get_customer_id(current_user)

        cursor.execute("""
            EXEC dbo.sp_GetCustomerOrders @CustomerID = ?
        """, customer_id)

        orders = []
        order_by_id = {}
        result_set = 0
        while True:
            if cursor.description:
                columns = [column[0] for column in cursor.description]
                rows = cursor.fetchall()
                if result_set == 0:
                    for row in rows:
                        item = dict(zip(columns, row))
                        item["items"] = []
                        order_by_id[item["OrderID"]] = item
                        orders.append(item)
                elif result_set == 1:
                    for row in rows:
                        item = dict(zip(columns, row))
                        order = order_by_id.get(item.get("OrderID"))
                        if order is not None:
                            order["items"].append({
                                "order_item_id": item.get("OrderItemID"),
                                "festival_name": item.get("FestivalName"),
                                "edition_year": item.get("EditionYear"),
                                "ticket_type": item.get("TypeName"),
                                "quantity": item.get("Quantity"),
                                "unit_price": float(item.get("UnitPrice") or 0),
                                "line_total": float(item.get("LineTotal") or 0),
                            })
                result_set += 1
            if not cursor.nextset():
                break

        return orders

    finally:
        cursor.close()
        connection.close()


# 7. GET ORDER DETAILS

@router.get("/{order_id}")
def get_order_details(
    order_id: int,
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()

    try:

        # ADMIN CAN VIEW ANY ORDER

        if is_admin(current_user):

            cursor.execute("""
                SELECT CustomerID
                FROM SalesOrders
                WHERE OrderID = ?
            """, order_id)

            order = cursor.fetchone()

            if order is None:
                raise HTTPException(
                    status_code=404,
                    detail="Order not found"
                )

            customer_id = order[0]

        # CUSTOMER CAN VIEW ONLY OWN ORDER

        else:
            customer_id = get_customer_id(current_user)

        cursor.execute("""
            SELECT
                SO.OrderID,
                SO.OrderDate,
                SO.Subtotal,
                SO.DiscountAmount,
                SO.TotalAmount,
                SO.OrderStatus,
                OI.OrderItemID,
                OI.EditionTicketTypeID,
                OI.Quantity,
                OI.UnitPrice,
                OI.LineTotal,
                F.FestivalName,
                FE.EditionYear,
                TT.TypeName
            FROM SalesOrders SO
            LEFT JOIN OrderItems OI
                ON SO.OrderID = OI.OrderID
            LEFT JOIN EditionTicketTypes ETT
                ON ETT.EditionTicketTypeID = OI.EditionTicketTypeID
            LEFT JOIN TicketTypes TT
                ON TT.TicketTypeID = ETT.TicketTypeID
            LEFT JOIN FestivalEditions FE
                ON FE.EditionID = ETT.EditionID
            LEFT JOIN Festivals F
                ON F.FestivalID = FE.FestivalID
            WHERE SO.OrderID = ?
              AND SO.CustomerID = ?
        """, order_id, customer_id)

        rows = cursor.fetchall()

        if not rows:
            raise HTTPException(
                status_code=404,
                detail="Order not found"
            )

        first = rows[0]

        return {
            "order_id": first[0],
            "order_date": first[1],
            "subtotal": float(first[2]),
            "discount_amount": float(first[3]),
            "total_amount": float(first[4]),
            "status": first[5],
            "items": [
                {
                    "order_item_id": row[6],
                    "edition_ticket_type_id": row[7],
                    "quantity": row[8],
                    "unit_price": float(row[9]),
                    "line_total": float(row[10]),
                    "festival_name": row[11],
                    "edition_year": row[12],
                    "ticket_type": row[13]
                }
                for row in rows
            ]
        }

    finally:
        cursor.close()
        connection.close()
