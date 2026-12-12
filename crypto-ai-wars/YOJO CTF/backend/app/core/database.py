"""Database engine, session factory, and the declarative base."""
from __future__ import annotations

import datetime as dt
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

if settings.database_url.startswith("sqlite"):
    # Local/test convenience: a single shared in-memory/file DB across threads.
    from sqlalchemy.pool import StaticPool

    engine = create_engine(
        settings.database_url,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
else:
    engine = create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        future=True,
    )

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


class Base(DeclarativeBase):
    pass


def utcnow() -> dt.datetime:
    """Timezone-aware UTC now. All stored timestamps use this."""
    return dt.datetime.now(dt.timezone.utc)


def aware(value: dt.datetime | None) -> dt.datetime | None:
    """Coerce a stored datetime to tz-aware UTC.

    PostgreSQL (timezone=True) returns aware datetimes; SQLite drops tzinfo.
    This keeps comparisons safe on both backends.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value


def get_db() -> Iterator[Session]:
    """FastAPI dependency yielding a scoped session with commit/rollback."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
