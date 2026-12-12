"""In-process async pub/sub for Server-Sent Events.

Broadcasts competition events (solves, first bloods, announcements, phase
changes, scoreboard-dirty signals) to connected clients. Single-replica only;
for multi-replica scale this would move to Redis pub/sub. Participant-facing
subscribers never receive hidden ranking data while the scoreboard is frozen —
the scoreboard route recomputes with the freeze cutoff, this bus only carries
"something changed" hints plus already-public facts.
"""
from __future__ import annotations

import asyncio
import json
from typing import Any

_subscribers: set[asyncio.Queue] = set()


async def subscribe() -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue(maxsize=100)
    _subscribers.add(q)
    return q


def unsubscribe(q: asyncio.Queue) -> None:
    _subscribers.discard(q)


def publish(event: str, data: dict[str, Any]) -> None:
    """Thread-safe-ish fan-out. Safe to call from sync request handlers."""
    payload = f"event: {event}\ndata: {json.dumps(data)}\n\n"
    for q in list(_subscribers):
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass  # slow client; drop this frame rather than block everyone
