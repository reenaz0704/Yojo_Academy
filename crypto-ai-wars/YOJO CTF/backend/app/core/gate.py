"""Queue requests before they reach the database.

A request keeps its database connection from the sign-in check until the response. With a few hundred
players at once, waiting requests held every connection while the ones that could finish had no thread left,
and the whole server stalled. Letting in fewer requests than there are connections makes the rest wait
their turn without holding anything. Password hashing is slow on purpose, so it has its own small queue and
a rush of logins does not hold up people who are already playing.
"""
from __future__ import annotations

import asyncio

from app.core.config import settings

_HASHING = {"/api/auth/login", "/api/auth/register", "/api/auth/reset-password"}
# Health checks, streams that stay open for hours, and the shared board (one request at a time builds it).
_UNGATED = {"/healthz", "/readyz", "/api/events", "/api/scoreboard"}


class RequestGate:
    def __init__(self, app):
        self.app = app
        self.hashing = asyncio.Semaphore(settings.max_hashing_requests)
        self.normal = asyncio.Semaphore(settings.max_active_requests)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] in _UNGATED:
            return await self.app(scope, receive, send)
        async with self.hashing if scope["path"] in _HASHING else self.normal:
            await self.app(scope, receive, send)
