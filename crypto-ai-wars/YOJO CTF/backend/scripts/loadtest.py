#!/usr/bin/env python3
"""Minimal dependency-free load tester (stdlib only).

Staged concurrency against read-heavy public endpoints that dominate live
traffic (scoreboard + competition status + landing). Reports p50/p95/p99,
RPS and error rate per stage.

Usage:
  python -m scripts.loadtest --base http://localhost:8000 --requests 2000 --stages 50,100,250

This is a LOCAL indicator, not a VPS capacity claim (see PERFORMANCE-REPORT.md).
Flag submission is a write path guarded by auth+CSRF+rate limits and is load-
reasoned separately; this tool focuses on the concurrent read/scoreboard load.
"""
from __future__ import annotations

import argparse
import statistics as st
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ENDPOINTS = ["/api/competition/status", "/api/scoreboard", "/healthz"]


def _one(base: str, path: str) -> tuple[float, bool]:
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(base + path, timeout=15) as r:
            r.read()
            ok = 200 <= r.status < 400
    except Exception:
        ok = False
    return (time.perf_counter() - t0) * 1000.0, ok


def stage(base: str, n: int, concurrency: int) -> dict:
    paths = [ENDPOINTS[i % len(ENDPOINTS)] for i in range(n)]
    t0 = time.perf_counter()
    lat, errs = [], 0
    with ThreadPoolExecutor(max_workers=concurrency) as ex:
        for ms, ok in ex.map(lambda p: _one(base, p), paths):
            lat.append(ms)
            errs += 0 if ok else 1
    wall = time.perf_counter() - t0
    lat.sort()
    def pct(p): return lat[min(len(lat) - 1, int(len(lat) * p))]
    return {
        "concurrency": concurrency, "requests": n,
        "rps": round(n / wall, 1),
        "avg_ms": round(st.mean(lat), 1),
        "p50_ms": round(pct(0.50), 1), "p95_ms": round(pct(0.95), 1), "p99_ms": round(pct(0.99), 1),
        "max_ms": round(max(lat), 1), "errors": errs, "error_rate": round(100 * errs / n, 2),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--requests", type=int, default=2000)
    ap.add_argument("--stages", default="50,100,250")
    args = ap.parse_args()
    print(f"target={args.base} requests/stage={args.requests}")
    print(f"{'conc':>5} {'rps':>8} {'avg':>8} {'p50':>8} {'p95':>8} {'p99':>8} {'max':>9} {'err%':>6}")
    for c in [int(x) for x in args.stages.split(",")]:
        r = stage(args.base, args.requests, c)
        print(f"{r['concurrency']:>5} {r['rps']:>8} {r['avg_ms']:>8} {r['p50_ms']:>8} {r['p95_ms']:>8} {r['p99_ms']:>8} {r['max_ms']:>9} {r['error_rate']:>6}")


if __name__ == "__main__":
    main()
