from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from .config import settings

database_url = make_url(settings.database_url)
if settings.require_postgres and database_url.get_backend_name() != "postgresql":
    raise RuntimeError("DATABASE_URL must point to PostgreSQL when REQUIRE_POSTGRES is enabled.")
if database_url.drivername in {"postgres", "postgresql"}:
    database_url = database_url.set(drivername="postgresql+psycopg")

connect_args = {}
if database_url.get_backend_name() == "sqlite":
    connect_args["check_same_thread"] = False
elif database_url.get_backend_name() == "postgresql":
    connect_args["connect_timeout"] = 5
engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def check_database_connection():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
