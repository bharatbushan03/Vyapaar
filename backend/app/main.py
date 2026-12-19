from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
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

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    with engine.begin() as connection:
        # Serialize table creation and demo seeding across PostgreSQL replicas.
        if connection.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(689433122)"))
        Base.metadata.create_all(bind=connection)
        with Session(bind=connection) as db:
            if db.scalar(select(Shop.id).limit(1)) is None:
                db.add(Shop(name="My Vyapaar Store", city="Jammu"))
                db.flush()
    yield


app = FastAPI(title="Vyapaar API", version="0.1.0", description="Backend and AI orchestration for Vyapaar MSME platform", lifespan=lifespan)
origins = [origin.strip() for origin in settings.api_cors_origins.split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
app.include_router(auth_router)
app.include_router(activity_router)
app.include_router(tenants_router)
app.include_router(storefront)
app.include_router(fulfillment)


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
