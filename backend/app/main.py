import asyncio
from contextlib import asynccontextmanager, suppress
import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .config import settings
from .database import Base, engine, check_database_connection
from .models.entities import Shop
from .routers.core import router
from .routers.auth import router as auth_router
from .routers.activity import router as activity_router
from .routers.tenants import router as tenants_router
from .routers.storefront import storefront, fulfillment
from .routers.payments import router as payments_router
from .routers.assistant import router as assistant_router, catalog_snapshot
from .routers.speech import router as speech_router
from .routers.whatsapp import router as whatsapp_router
from .services import cashfree
from .services.catalog_search import maintain_index
from .services.pickup_payments import reconcile_pending

logger = logging.getLogger(__name__)


async def reconcile_pickup_payments():
    while True:
        await asyncio.sleep(60)
        try:
            await asyncio.to_thread(reconcile_pending)
        except SQLAlchemyError:
            logger.warning("Payment reconciliation could not access the database. Will retry.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    with engine.begin() as connection:
        # Serialize table creation and demo seeding across PostgreSQL replicas.
        if connection.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(689433122)"))
        Base.metadata.create_all(bind=connection)
        pickup_columns = {column["name"] for column in inspect(connection).get_columns("pickup_orders")}
        if "source" not in pickup_columns:
            connection.execute(text("ALTER TABLE pickup_orders ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'app'"))
        if "pickup_at" not in pickup_columns:
            connection.execute(text("ALTER TABLE pickup_orders ADD COLUMN pickup_at TIMESTAMP"))
        columns = {column["name"] for column in inspect(connection).get_columns("shop_applications")}
        for name in ("latitude", "longitude"):
            if name not in columns:
                connection.execute(text(f"ALTER TABLE shop_applications ADD COLUMN {name} FLOAT"))
        with Session(bind=connection) as db:
            if db.scalar(select(Shop.id).limit(1)) is None:
                db.add(Shop(name="My Vyapaar Store", city="Jammu"))
                db.flush()
    workers = []
    if cashfree.configured():
        workers.append(asyncio.create_task(reconcile_pickup_payments()))
    if settings.elasticsearch_url:
        workers.append(asyncio.create_task(maintain_index(catalog_snapshot)))
    try:
        yield
    finally:
        for worker in workers:
            worker.cancel()
            with suppress(asyncio.CancelledError):
                await worker


app = FastAPI(title="Vyapaar API", version="0.1.0", description="Backend and AI orchestration for Vyapaar MSME platform", lifespan=lifespan)
origins = [origin.strip() for origin in settings.api_cors_origins.split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
app.include_router(auth_router)
app.include_router(activity_router)
app.include_router(tenants_router)
app.include_router(storefront)
app.include_router(fulfillment)
app.include_router(payments_router)
app.include_router(assistant_router)
app.include_router(speech_router)
app.include_router(whatsapp_router)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    # Raw inputs can contain numbers that JSON cannot encode, such as infinity.
    errors = [{key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/health")
def health():
    try:
        check_database_connection()
    except SQLAlchemyError:
        logger.warning("Database health check failed")
        raise HTTPException(status_code=503, detail="Database unavailable.") from None
    return {"status": "ok", "service": "vyapaar-api", "database": "connected"}
