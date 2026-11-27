import logging
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field, field_validator
from decimal import Decimal
from uuid import uuid4
from typing import Literal
from app.database import get_connection
from app.security import get_current_user
from app.services.reservations import expire_reservations
from app.db_errors import db_message
router = APIRouter(prefix="/payments", tags=["Payment & Refund Management"])
logger = logging.getLogger(__name__)
# REQUEST MODELS
class PaymentCreate(BaseModel):
    order_id: int
    payment_method: Literal["CASH", "BANK_TRANSFER", "DEBIT_CARD", "CREDIT_CARD"]
class RefundCreate(BaseModel):
    order_id: int
    ticket_ids: list[int] = Field(min_length=1)
    refund_reason: str

    @field_validator("ticket_ids")
    @classmethod
    def validate_ticket_ids(cls, values: list[int]) -> list[int]:
        if len(values) != len(set(values)):
            raise ValueError("Ticket IDs must not contain duplicates.")
        return values

    @field_validator("refund_reason")
    @classmethod
    def validate_refund_reason(cls, value: str) -> str:
        value = value.strip()
        if not 3 <= len(value) <= 250:
            raise ValueError("Refund reason must be between 3 and 250 characters.")
        return value
# CUSTOMER HELPER
def get_customer_id(cursor, current_user):
    user_id = current_user.get("user_id", current_user.get("sub"))
    if user_id is None:
        raise HTTPException(status_code=401, detail="Invalid user information")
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
# 1. PROCESS PAYMENT
@router.post("/")
def process_payment(
    payment: PaymentCreate,
    current_user=Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()

    try:
        customer_id = get_customer_id(cursor, current_user)
        expire_reservations(cursor)
        connection.commit()

        # Siparişin bu müşteriye ait olduğunu kontrol et
        cursor.execute("""
            SELECT OrderID
            FROM SalesOrders
            WHERE OrderID = ?
              AND CustomerID = ?
        """, payment.order_id, customer_id)

        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=404,
                detail="Order not found."
            )

        # Benzersiz ödeme referansı oluştur
        payment_reference = f"PAY-{uuid4().hex[:16].upper()}"

        # Stored procedure çağır
        cursor.execute("""
            DECLARE @NewPaymentID INT;

            EXEC dbo.sp_ProcessPayment
                @OrderID = ?,
                @PaymentMethod = ?,
                @PaymentReference = ?,
                @PaymentID = @NewPaymentID OUTPUT;

            SELECT @NewPaymentID AS PaymentID;
        """,
            payment.order_id,
            payment.payment_method,
            payment_reference
        )

        result = None

        while True:
            if cursor.description:
                columns = [column[0] for column in cursor.description]
                rows = cursor.fetchall()

                if rows and "PaymentID" in columns:
                    result = [
                        dict(zip(columns, row))
                        for row in rows
                    ]

            if not cursor.nextset():
                break

        if not result:
            raise Exception("Payment could not be processed.")

        connection.commit()

        return {
            "message": "Payment processed successfully.",
            "payment": {
                "payment_id": result[-1]["PaymentID"],
                "payment_reference": payment_reference,
                "order_id": payment.order_id,
                "payment_status": "SUCCESSFUL"
            }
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
# 2. GET CUSTOMER PAYMENTS
@router.get("/")
def get_customer_payments(
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        customer_id = get_customer_id(cursor, current_user)
        cursor.execute("""
            SELECT
                P.PaymentID,
                P.OrderID,
                P.PaymentReference,
                P.Amount,
                P.PaymentMethod,
                P.PaymentStatus,
                P.PaymentDate,
                SO.OrderStatus,
                COALESCE(R.RefundedAmount, 0) AS RefundedAmount,
                CASE
                    WHEN EXISTS (
                        SELECT 1
                        FROM OrderItems OI
                        INNER JOIN Tickets T ON T.OrderItemID = OI.OrderItemID
                        WHERE OI.OrderID = P.OrderID
                          AND T.TicketStatus = 'USED'
                    ) THEN 1 ELSE 0
                END AS HasUsedTickets,
                CASE WHEN EXISTS (
                    SELECT 1
                    FROM OrderItems OI
                    INNER JOIN Tickets T ON T.OrderItemID = OI.OrderItemID
                    INNER JOIN EditionTicketTypes ETT ON ETT.EditionTicketTypeID = OI.EditionTicketTypeID
                    INNER JOIN FestivalEditions FE ON FE.EditionID = ETT.EditionID
                    WHERE OI.OrderID = P.OrderID
                      AND T.TicketStatus = 'VALID'
                      AND (FE.EditionStatus = 'CANCELLED'
                           OR FE.StartDate > CAST(SYSDATETIME() AS DATE))
                ) THEN 1 ELSE 0 END AS HasRefundableTickets
            FROM Payments P
            INNER JOIN SalesOrders SO
                ON P.OrderID = SO.OrderID
            OUTER APPLY (
                SELECT SUM(RF.Amount) AS RefundedAmount
                FROM Refunds RF
                WHERE RF.PaymentID = P.PaymentID
                  AND RF.RefundStatus = 'SUCCESSFUL'
            ) R
            WHERE SO.CustomerID = ?
            ORDER BY P.PaymentDate DESC
        """, customer_id)
        rows = cursor.fetchall()
        payments = []
        for row in rows:
            refunded_amount = Decimal(row[8] or 0)
            refundable_amount = max(Decimal("0"), Decimal(row[3]) - refunded_amount)
            payments.append({
                "payment_id": row[0],
                "order_id": row[1],
                "payment_reference": row[2],
                "amount": float(row[3]),
                "payment_method": row[4],
                "payment_status": row[5],
                "payment_date": row[6],
                "order_status": row[7],
                "refunded_amount": float(refunded_amount),
                "refundable_amount": float(refundable_amount),
                "has_used_tickets": bool(row[9]),
                "refund_eligible": (
                    row[5] in ("SUCCESSFUL", "PARTIALLY_REFUNDED")
                    and row[7] in ("PAID", "PARTIALLY_REFUNDED")
                    and refundable_amount > 0
                    and bool(row[10])
                )
            })
        return payments
    finally:
        cursor.close()
        connection.close()
# 3. CREATE REFUND
@router.post("/refunds")
def process_refund(
    data: RefundCreate,
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        customer_id = get_customer_id(cursor, current_user)
        cursor.execute("""
            SELECT P.PaymentID
            FROM Payments P
            INNER JOIN SalesOrders SO ON SO.OrderID = P.OrderID
            WHERE P.OrderID = ? AND SO.CustomerID = ?
              AND P.PaymentStatus IN ('SUCCESSFUL', 'PARTIALLY_REFUNDED')
        """, data.order_id, customer_id)
        payment = cursor.fetchone()
        if payment is None:
            raise HTTPException(
                status_code=404,
                detail="Successful payment not found for this order"
            )

        placeholders = ", ".join("(?)" for _ in data.ticket_ids)
        ticket_placeholders = ", ".join("?" for _ in data.ticket_ids)
        cursor.execute(f"""
            SELECT COUNT(DISTINCT T.TicketID)
            FROM Tickets T
            INNER JOIN OrderItems OI ON OI.OrderItemID = T.OrderItemID
            WHERE OI.OrderID = ? AND T.TicketID IN ({ticket_placeholders})
        """, data.order_id, *data.ticket_ids)
        if cursor.fetchone()[0] != len(data.ticket_ids):
            raise HTTPException(status_code=400, detail="Every selected ticket must belong to this order.")

        refund_reference = f"REF-{uuid4().hex[:16].upper()}"
        cursor.execute(f"""
            DECLARE @T dbo.RefundTicketInput;
            INSERT INTO @T (TicketID) VALUES {placeholders};
            EXEC dbo.sp_ProcessRefund
                @OrderID = ?,
                @Tickets = @T,
                @RefundReference = ?,
                @RefundReason = ?
        """, *data.ticket_ids, data.order_id, refund_reference, data.refund_reason)
        result = None
        while True:
            if cursor.description:
                columns = [column[0] for column in cursor.description]
                rows = cursor.fetchall()
                if rows and {"RefundAmount", "RefundedTickets"}.issubset(columns):
                    result = dict(zip(columns, rows[0]))
            if not cursor.nextset():
                break
        if result is None:
            raise RuntimeError("Refund could not be processed.")
        connection.commit()
        return {
            "message": "Refund processed successfully",
            "refund_reference": refund_reference,
            "order_id": data.order_id,
            "refund_amount": float(result.get("RefundAmount") or 0),
            "refunded_tickets": result.get("RefundedTickets"),
            "remaining_refundable_amount": float(result.get("RemainingRefundableAmount") or 0),
            "status": result.get("RefundResult") or "SUCCESSFUL",
        }
    except HTTPException:
        connection.rollback()
        raise
    except Exception as error:
        logger.exception("Refund processing failed for order %s", data.order_id)
        connection.rollback()
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()


@router.get("/orders/{order_id}/refundable-tickets")
def get_refundable_tickets(order_id: int, current_user: dict = Depends(get_current_user)):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        customer_id = get_customer_id(cursor, current_user)
        cursor.execute("SELECT OrderID FROM SalesOrders WHERE OrderID = ? AND CustomerID = ?", order_id, customer_id)
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Order not found.")
        cursor.execute("""
            SELECT T.TicketID, T.TicketCode, TT.TypeName, F.FestivalName,
                FE.StartDate, T.TicketStatus,
                CAST(ROUND(OI.UnitPrice * SO.TotalAmount / NULLIF(SO.Subtotal, 0), 2) AS DECIMAL(12, 2)) AS RefundValue,
                CASE
                    WHEN T.TicketStatus <> 'VALID' THEN 'Ticket is not valid.'
                    WHEN FE.EditionStatus <> 'CANCELLED'
                         AND FE.StartDate <= CAST(SYSDATETIME() AS DATE) THEN 'The edition has already started.'
                    ELSE NULL
                END AS ReasonIfNot,
                CASE WHEN T.TicketStatus = 'VALID'
                    AND (FE.EditionStatus = 'CANCELLED'
                         OR FE.StartDate > CAST(SYSDATETIME() AS DATE))
                    THEN 1 ELSE 0 END AS Refundable
            FROM Tickets T
            INNER JOIN OrderItems OI ON OI.OrderItemID = T.OrderItemID
            INNER JOIN SalesOrders SO ON SO.OrderID = OI.OrderID
            INNER JOIN EditionTicketTypes ETT ON ETT.EditionTicketTypeID = OI.EditionTicketTypeID
            INNER JOIN TicketTypes TT ON TT.TicketTypeID = ETT.TicketTypeID
            INNER JOIN FestivalEditions FE ON FE.EditionID = ETT.EditionID
            INNER JOIN Festivals F ON F.FestivalID = FE.FestivalID
            WHERE SO.OrderID = ?
            ORDER BY T.TicketID
        """, order_id)
        return [
            {
                "ticket_id": row[0], "ticket_code": row[1], "ticket_type": row[2],
                "festival_name": row[3], "edition_start_date": row[4],
                "status": row[5], "refundable": bool(row[8]),
                "refund_value": float(row[6] or 0), "reason_if_not": row[7],
            }
            for row in cursor.fetchall()
        ]
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=400, detail=db_message(error))
    finally:
        cursor.close()
        connection.close()
# 4. GET CUSTOMER REFUNDS
@router.get("/refunds")
def get_customer_refunds(
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        customer_id = get_customer_id(cursor, current_user)
        cursor.execute("""
            SELECT
                R.RefundID,
                P.OrderID,
                R.PaymentID,
                R.RefundReference,
                R.Amount,
                R.RefundReason,
                R.RefundStatus,
                R.RefundDate
            FROM Refunds R
            INNER JOIN Payments P
                ON R.PaymentID = P.PaymentID
            INNER JOIN SalesOrders SO
                ON P.OrderID = SO.OrderID
            WHERE SO.CustomerID = ?
            ORDER BY R.RefundDate DESC
        """, customer_id)
        rows = cursor.fetchall()
        return [
            {
                "refund_id": row[0],
                "order_id": row[1],
                "payment_id": row[2],
                "refund_reference": row[3],
                "amount": float(row[4]),
                "reason": row[5],
                "status": row[6],
                "refund_date": row[7]
            }
            for row in rows
        ]
    finally:
        cursor.close()
        connection.close()
# 5. GET PAYMENT DETAILS
@router.get("/{payment_id}")
def get_payment_details(
    payment_id: int,
    current_user: dict = Depends(get_current_user)
):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        customer_id = get_customer_id(cursor, current_user)
        cursor.execute("""
            SELECT
                P.PaymentID,
                P.OrderID,
                P.PaymentReference,
                P.Amount,
                P.PaymentMethod,
                P.PaymentStatus,
                P.PaymentDate
            FROM Payments P
            INNER JOIN SalesOrders SO
                ON P.OrderID = SO.OrderID
            WHERE P.PaymentID = ?
              AND SO.CustomerID = ?
        """, payment_id, customer_id)
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Payment not found")
        return {
            "payment_id": row[0],
            "order_id": row[1],
            "payment_reference": row[2],
            "amount": float(row[3]),
            "payment_method": row[4],
            "payment_status": row[5],
            "payment_date": row[6]
        }
    finally:
        cursor.close()
        connection.close()
