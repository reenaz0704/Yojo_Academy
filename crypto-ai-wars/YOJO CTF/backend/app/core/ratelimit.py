"""In-process sliding-window rate limiter.

Adequate for a single-backend-replica event. If the platform is scaled to
multiple backend replicas, swap the backing store for Redis (the interface
here is intentionally tiny). Load testing (spec §35) decides whether that is
needed; it is not provisioned by default.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

_lock = threading.Lock()
_hits: dict[str, deque[float]] = defaultdict(deque)


def allow(key: str, max_n: int, window_seconds: int) -> bool:
    """Record a hit and return True if within the limit."""
    now = time.time()
    with _lock:
        dq = _hits[key]
        cutoff = now - window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= max_n:
            return False
        dq.append(now)
        return True


def count(key: str, window_seconds: int) -> int:
    now = time.time()
    with _lock:
        dq = _hits[key]
        cutoff = now - window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()
        return len(dq)
