import logging

from app.database import get_connection


logger = logging.getLogger(__name__)


def acquire_expiration_lock(cursor) -> bool:
    """Use a SQL Server session lock to coordinate all app instances."""
    cursor.execute("""
        DECLARE @LockResult INT;
        EXEC @LockResult = sys.sp_getapplock
            @Resource = ?,
            @LockMode = 'Exclusive',
            @LockOwner = 'Session',
            @LockTimeout = 0;
        SELECT @LockResult;
    """, "FrequencyReservationExpiration")
    return cursor.fetchone()[0] >= 0


def expire_reservations(cursor, lock_acquired: bool = False) -> int:
    """Expire timed-out reservations through the existing stored procedure."""
    if not lock_acquired and not acquire_expiration_lock(cursor):
        return 0

    cursor.execute("EXEC dbo.sp_ExpireReservations")

    expired_count = 0
    while True:
        if cursor.description:
            columns = [column[0] for column in cursor.description]
            rows = cursor.fetchall()
            if rows and "ExpiredReservations" in columns:
                expired_count += sum(
                    int(row[columns.index("ExpiredReservations")])
                    for row in rows
                )

        if not cursor.nextset():
            break

    return expired_count


def sync_edition_statuses(cursor) -> None:
    """Update edition lifecycle statuses and drain procedure result sets."""
    cursor.execute("EXEC dbo.sp_SyncEditionStatuses")
    while True:
        if cursor.description:
            cursor.fetchall()
        if not cursor.nextset():
            break


def run_scheduled_expiration() -> bool:
    """Run the database expiration procedure once, guarded across API workers.

    The application lock is session scoped and released when this connection is
    closed. SQL Server serializes this task across multiple Uvicorn workers.
    """
    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor()
        if not acquire_expiration_lock(cursor):
            connection.rollback()
            return False

        expire_reservations(cursor, lock_acquired=True)
        sync_edition_statuses(cursor)
        connection.commit()
        return True
    except Exception:
        if connection is not None:
            try:
                connection.rollback()
            except Exception:
                pass
        # Avoid logging driver messages, which can include connection details.
        logger.warning("Reservation expiration could not connect or complete; it will retry.")
        return False
    finally:
        if cursor is not None:
            try:
                cursor.close()
            except Exception:
                pass
        if connection is not None:
            try:
                connection.close()
            except Exception:
                pass
