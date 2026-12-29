"""Crypto AI Wars — FastAPI application entrypoint."""
from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine
from app.core.gate import RequestGate
from app.routers import (
    admin,
    auth,
    challenges,
    dashboard,
    feedback,
    integration,
    path_quiz,
    scoreboard,
    submissions,
    teams,
)

logging.basicConfig(
    level=logging.INFO,
    format='{"level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}',
)
log = logging.getLogger("caw")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.validate_production_secrets()
    # Ensure the single competition row exists.
    from app.core.database import SessionLocal
    from app.services.competition import get_competition

    with SessionLocal() as db:
        get_competition(db)
    log.info("Crypto AI Wars backend started (env=%s)", settings.environment)
    yield


app = FastAPI(title="Crypto AI Wars API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    # API responses are JSON/file; a strict CSP keeps any error HTML inert.
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    return response


# Added last, so it is the outermost layer: requests wait here before anything else runs.
app.add_middleware(RequestGate)


for r in (auth, teams, challenges, submissions, scoreboard, dashboard, admin, integration, path_quiz, feedback):
    app.include_router(r.router)


@app.get("/healthz", tags=["ops"])
def healthz():
    return {"status": "ok"}


@app.get("/readyz", tags=["ops"])
def readyz():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ready"}
    except Exception as exc:  # pragma: no cover
        return JSONResponse({"status": "not_ready", "error": str(exc)}, status_code=503)
