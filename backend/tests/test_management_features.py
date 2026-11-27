import sys
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import HTTPException

from app.routers import orders, staff
from app.routers.payments import RefundCreate
from app.security import verify_password
from app.routers.staff import StaffAccountCreate
from app.routers.artists import PerformanceCreate, _validate_performance
from app.routers.festival_management import _validate_festival_day
from app.services import reservations


class FakeCursor:
    def __init__(self, lock_result=0):
        self.lock_result = lock_result
        self.procedure_called = False
        self.sync_procedure_called = False
        self.executions = []
        self.description = None
        self._row = None

    def execute(self, query, *params):
        self.executions.append((query, params))
        if "sp_getapplock" in query:
            self._row = (self.lock_result,)
        elif "sp_ExpireReservations" in query:
            self.procedure_called = True
            self.description = [("ExpiredReservations",)]
        elif "sp_SyncEditionStatuses" in query:
            self.sync_procedure_called = True
        return self

    def fetchone(self):
        row, self._row = self._row, None
        return row

    def fetchall(self):
        return [(0,)] if self.procedure_called else []

    def nextset(self):
        self.description = None
        return False

    def close(self):
        pass


class FakeConnection:
    def __init__(self, cursor):
        self.fake_cursor = cursor
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def cursor(self):
        return self.fake_cursor

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


class FakeStaffCursor:
    def __init__(self):
        self.last_query = ""
        self.params = ()
        self.executions = []
        self._row = None

    def execute(self, query, *params):
        self.last_query = query
        self.params = params
        self.executions.append((query, params))
        if "SELECT UserID FROM UserAccounts" in query:
            self._row = None
        elif "INSERT INTO UserAccounts" in query:
            self._row = (41,)
        elif "INSERT INTO Staff" in query:
            self._row = (12,)
        return self

    def fetchone(self):
        row, self._row = self._row, None
        return row

    def close(self):
        pass


class FakeOrderResultsCursor:
    def __init__(self):
        self.result_index = 0
        self.description = None

    def execute(self, query, *params):
        self.description = [(name,) for name in (
            "OrderID", "CustomerID", "OrderDate", "Subtotal",
            "DiscountAmount", "TotalAmount", "OrderStatus", "NumberOfOrderItems",
        )]
        return self

    def fetchall(self):
        if self.result_index == 0:
            return [(71, 5, "2026-11-18", 100.0, 0.0, 100.0, "PAID", 1)]
        if self.result_index == 1:
            return [(71, 801, "Frequency Fest", 2026, "General", 2, 50.0, 100.0)]
        return []

    def nextset(self):
        self.result_index += 1
        if self.result_index == 1:
            self.description = [(name,) for name in (
                "OrderID", "OrderItemID", "FestivalName", "EditionYear",
                "TypeName", "Quantity", "UnitPrice", "LineTotal",
            )]
            return True
        self.description = None
        return False

    def close(self):
        pass


class FakeAssignmentCursor:
    def __init__(self):
        self.rows = [("ACTIVE",), (date(2026, 11, 18), "ACTIVE", date(2026, 11, 18)), (4,), (321,)]

    def execute(self, query, *params):
        return self

    def fetchone(self):
        return self.rows.pop(0)


class ValidationCursor:
    def __init__(self, rows):
        self.rows = list(rows)

    def execute(self, query, *params):
        return self

    def fetchone(self):
        return self.rows.pop(0)


class ManagementFeatureTests(unittest.TestCase):
    def test_festival_day_must_be_inside_edition_and_unique(self):
        cursor = ValidationCursor([
            (date(2027, 7, 10), date(2027, 7, 10), date(2027, 7, 12)),
            (date(2026, 11, 21),),
            (3,),
        ])
        with self.assertRaises(HTTPException) as raised:
            _validate_festival_day(cursor, 1, date(2027, 7, 10))
        self.assertEqual(raised.exception.status_code, 409)

    def test_performance_time_must_match_selected_festival_day(self):
        cursor = ValidationCursor([
            (date(2027, 7, 10), date(2027, 7, 10), date(2027, 7, 12)),
        ])
        data = PerformanceCreate(
            edition_id=1,
            festival_day_id=2,
            stage_id=3,
            artist_id=4,
            performance_name="Test performance",
            start_time=datetime(2027, 7, 11, 18),
            end_time=datetime(2027, 7, 11, 19),
        )
        with self.assertRaises(HTTPException) as raised:
            _validate_performance(cursor, data)
        self.assertEqual(raised.exception.status_code, 400)

    def test_performance_stage_time_overlap_is_rejected(self):
        cursor = ValidationCursor([
            (date(2027, 7, 10), date(2027, 7, 10), date(2027, 7, 12)),
            (9,),
        ])
        data = PerformanceCreate(
            edition_id=1,
            festival_day_id=2,
            stage_id=3,
            artist_id=None,
            performance_name="Overlapping performance",
            start_time=datetime(2027, 7, 10, 18),
            end_time=datetime(2027, 7, 10, 19),
        )
        with self.assertRaises(HTTPException) as raised:
            _validate_performance(cursor, data)
        self.assertEqual(raised.exception.status_code, 409)

    def test_expiration_skips_when_another_worker_holds_database_lock(self):
        cursor = FakeCursor(lock_result=-1)
        connection = FakeConnection(cursor)
        with patch.object(reservations, "get_connection", return_value=connection):
            result = reservations.run_scheduled_expiration()
        self.assertFalse(result)
        self.assertFalse(cursor.procedure_called)
        self.assertTrue(connection.rolled_back)
        self.assertTrue(connection.closed)

    def test_scheduled_expiration_syncs_edition_statuses_when_lock_is_acquired(self):
        cursor = FakeCursor(lock_result=0)
        connection = FakeConnection(cursor)
        with patch.object(reservations, "get_connection", return_value=connection):
            result = reservations.run_scheduled_expiration()
        self.assertTrue(result)
        self.assertTrue(cursor.procedure_called)
        self.assertTrue(cursor.sync_procedure_called)
        self.assertTrue(connection.committed)
        self.assertTrue(connection.closed)

    def test_expiration_database_failure_is_safe_and_retryable(self):
        with patch.object(reservations, "get_connection", side_effect=RuntimeError("offline")):
            self.assertFalse(reservations.run_scheduled_expiration())

    def test_admin_staff_account_creates_role_three_profile_with_hashed_password(self):
        cursor = FakeStaffCursor()
        connection = FakeConnection(cursor)
        data = StaffAccountCreate(
            email="new.staff@example.com",
            password="Long-Temporary-Password-91",
            first_name="Casey",
            last_name="Staff",
            job_title="Entrance Staff",
            hire_date=date(2026, 11, 18),
        )
        with patch.object(staff, "get_connection", return_value=connection):
            result = staff.create_staff_account(data, {"role_id": 1})

        user_insert = next(params for query, params in cursor.executions if "INSERT INTO UserAccounts" in query)
        self.assertEqual(user_insert[0], "new.staff@example.com")
        self.assertNotEqual(user_insert[1], data.password)
        self.assertTrue(verify_password(data.password, user_insert[1]))
        self.assertIn("VALUES (3, ?, ?, 1, SYSDATETIME())", next(query for query, _ in cursor.executions if "INSERT INTO UserAccounts" in query))
        self.assertEqual(result["staff_id"], 12)
        self.assertNotIn("password", result)
        self.assertTrue(connection.committed)

    def test_staff_account_creation_rejects_non_admin(self):
        data = StaffAccountCreate(
            email="new.staff@example.com", password="Long-Temporary-Password-91",
            first_name="Casey", last_name="Staff", job_title="Entrance Staff",
            hire_date=date(2026, 11, 18),
        )
        with self.assertRaises(HTTPException) as raised:
            staff.create_staff_account(data, {"role_id": 3})
        self.assertEqual(raised.exception.status_code, 403)

    def test_customer_cannot_cancel_another_customers_order(self):
        cursor = FakeStaffCursor()
        cursor._row = (900,)
        connection = FakeConnection(cursor)
        with patch.object(orders, "get_connection", return_value=connection), patch.object(
            orders, "get_customer_id", return_value=5
        ):
            with self.assertRaises(HTTPException) as raised:
                orders.cancel_order(99, {"role_id": 2, "user_id": 1})
        self.assertEqual(raised.exception.status_code, 403)
        self.assertFalse(any("sp_CancelOrder" in query for query, _ in cursor.executions))

    def test_customer_order_history_includes_ticket_line_details(self):
        cursor = FakeOrderResultsCursor()
        connection = FakeConnection(cursor)
        with patch.object(orders, "get_connection", return_value=connection), patch.object(
            orders, "get_customer_id", return_value=5
        ), patch.object(orders, "expire_reservations", return_value=0):
            result = orders.get_customer_orders({"role_id": 2, "user_id": 1})
        self.assertEqual(result[0]["OrderID"], 71)
        self.assertEqual(result[0]["items"][0]["quantity"], 2)
        self.assertEqual(result[0]["items"][0]["ticket_type"], "General")

    def test_assignment_overlap_is_rejected(self):
        from datetime import datetime
        cursor = FakeAssignmentCursor()
        with patch.object(staff, "db_now", return_value=datetime(2026, 11, 18, 8)):
            with self.assertRaises(HTTPException) as raised:
                staff.validate_assignment(
                    cursor, 12, 4, 9,
                    datetime(2026, 11, 18, 10), datetime(2026, 11, 18, 11),
                    "ASSIGNED",
                )
        self.assertEqual(raised.exception.status_code, 409)

    def test_refund_request_requires_unique_ticket_ids_and_stripped_reason(self):
        request = RefundCreate(order_id=4, ticket_ids=[12, 13], refund_reason="  Changed plans  ")
        self.assertEqual(request.ticket_ids, [12, 13])
        self.assertEqual(request.refund_reason, "Changed plans")
        for request_data in (
            {"order_id": 4, "ticket_ids": [], "refund_reason": "Changed plans"},
            {"order_id": 4, "ticket_ids": [12, 12], "refund_reason": "Changed plans"},
            {"order_id": 4, "ticket_ids": [12], "refund_reason": "  "},
            {"order_id": 4, "ticket_ids": [12], "refund_reason": "No"},
        ):
            with self.subTest(request=request_data), self.assertRaises(ValueError):
                RefundCreate(**request_data)


if __name__ == "__main__":
    unittest.main()
