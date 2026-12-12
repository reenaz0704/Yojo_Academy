# Performance Report — Crypto AI Wars

## ⚠️ Scope and honesty
These numbers are from a **local Docker stack on one developer machine**
(Docker Desktop VM, 16 logical CPUs), backend running **2 Uvicorn workers**
against PostgreSQL 16 in a sibling container. They indicate the application is
efficient and has **no errors under concurrency**; they are **not** a VPS
capacity guarantee. **Do not quote a participant ceiling from this.** Re-run on
the actual VPS, with its real CPU/RAM and network, before the event.

## Method
`backend/scripts/loadtest.py` (stdlib only) drives the read-heavy public
endpoints that dominate live traffic during an event — `/api/competition/status`,
`/api/scoreboard`, `/healthz` — at rising concurrency. 3000 requests per stage.
Scoreboard had real solved data (one competitor, from the E2E run).

## Results (3000 requests/stage)
| Concurrency | RPS | avg ms | p50 | p95 | p99 | max | errors |
|---|---|---|---|---|---|---|---|
| 50  | 389 | 127  | 132  | 185  | 210  | 308  | 0.0% |
| 100 | 395 | 248  | 256  | 304  | 322  | 372  | 0.0% |
| 250 | 391 | 594  | 622  | 688  | 714  | 755  | 0.0% |
| 500 | 371 | 1123 | 1250 | 1511 | 1555 | 1595 | 0.0% |

- **Zero errors at every stage up to 500 concurrent connections.**
- Throughput holds at ~380–395 rps; latency rises linearly with concurrency as
  expected for 2 workers (requests queue, none fail). p99 stays under 1.6 s even
  at 500 concurrent.
- The scoreboard (the heaviest public query) stayed stable with live data.

## Interpretation for the event
- A workshop cohort is typically tens to low-hundreds of participants. At ~100
  concurrent the p99 was ~320 ms — comfortable.
- The scoreboard also pushes updates over SSE, so clients need not poll hard;
  this keeps steady-state load far below these synthetic bursts.

## Tuning levers (apply on the VPS, then re-measure)
1. **Uvicorn workers** — set to ~`2 × vCPU` on the VPS (compose `--workers`).
2. **DB pool** — raise `pool_size`/`max_overflow` to match worker count.
3. **Scoreboard** — already a single aggregate query; add a short TTL cache if a
   very large field makes it hot.
4. **Rate limiter + SSE bus are in-process** — fine for one replica. For
   multiple replicas, move both to Redis (see KNOWN-ISSUES / SECURITY-REPORT).
5. Put static/Next assets behind the CDN/Traefik cache.

## Not tested here (do on the VPS)
- Sustained write load (concurrent flag submissions) beyond the correctness
  tests — the DB uniqueness constraints make these safe but add contention.
- Real network latency and TLS termination overhead.
- 1000-user soak over the full event window.
