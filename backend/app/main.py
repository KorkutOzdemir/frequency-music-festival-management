import asyncio
import contextlib
import logging
import os
from contextlib import asynccontextmanager

from fastapi.middleware.cors import CORSMiddleware
from app.routers.auth import router as auth_router
from fastapi import FastAPI, HTTPException
from app.database import get_connection
from app.services.reservations import run_scheduled_expiration, sync_edition_statuses
from app.routers.festivals import router as festivals_router
from app.routers.artists import router as artists_router
from app.routers.tickets import router as tickets_router
from app.routers.orders import router as orders_router
from app.routers.payments import router as payments_router
from app.routers.ticket_operations import router as ticket_operations_router
from app.routers.staff import router as staff_router
from app.routers.festival_management import router as festival_management_router

logger = logging.getLogger(__name__)


async def reservation_expiration_loop(stop_event: asyncio.Event) -> None:
    """Periodically run the existing stored procedure while the API is alive."""
    try:
        interval = int(os.getenv("RESERVATION_EXPIRATION_INTERVAL_SECONDS", "60"))
        if interval < 10:
            raise ValueError
    except ValueError:
        interval = 60
        logger.warning("Invalid reservation expiration interval; using 60 seconds.")

    while not stop_event.is_set():
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
        except asyncio.TimeoutError:
            await asyncio.to_thread(run_scheduled_expiration)


@asynccontextmanager
async def lifespan(_: FastAPI):
    connection = get_connection()
    cursor = connection.cursor()
    try:
        sync_edition_statuses(cursor)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()

    stop_event = asyncio.Event()
    expiration_task = asyncio.create_task(reservation_expiration_loop(stop_event))
    try:
        yield
    finally:
        stop_event.set()
        expiration_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await expiration_task


app = FastAPI(
    title="Music Festival Management System",
    description="Music Festival Management API",
    version="1.0.0",
    lifespan=lifespan,
)

cors_allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(festivals_router)
app.include_router(festival_management_router)
app.include_router(artists_router)
app.include_router(tickets_router)
app.include_router(orders_router)
app.include_router(payments_router)
app.include_router(ticket_operations_router)
app.include_router(staff_router)

@app.get("/")
def home():
    return {
        "message": "Music Festival Management API",
        "status": "running"
    }

@app.get("/health/database")
def database_health():
    try:
        connection = get_connection()
        cursor = connection.cursor()

        cursor.execute("SELECT DB_NAME()")
        database_name = cursor.fetchone()[0]

        cursor.close()
        connection.close()

        return {
            "status": "connected",
            "database": database_name
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Database connection check failed"
        )
