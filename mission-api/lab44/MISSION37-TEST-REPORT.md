# Mission 37 — SOC Lab 01: Brute Force Attack Investigation
## Complete Remote Testing & Verification Report

**Date:** 2026-12-04  **Tester perspective:** real student, live browser + live API
**Environment:** mission-api on `127.0.0.1:8100` (uvicorn), static frontend on `:8000`,
hardened Traefik lab proxy on `:8088`, Docker Desktop (macOS). Lab host pattern
`soc-01-<rand>.127.0.0.1.nip.io:8088`.

All testing was performed against **running containers** through the real reverse proxy,
not by source-code reading alone. Two live student sessions were provisioned, one solved
end-to-end through the browser UI, flag submitted through the Academy API, XP verified,
and containers cleaned up.

---

## Status table

| # | Area | Result | Evidence |
|---|------|--------|----------|
| 1 | Mission registration (SOC-01 card: Beginner, 100 XP, Defensive path) | **PASS** | card renders, 37 labs total |
| 2 | Mission page (scenario/access/goal, 3 hints collapsed, no solutions) | **PASS** | hints collapsed by default |
| 3 | Lab launch (auth → session/start → container → proxy → browser) | **PASS** | Overview served 200 via nip.io proxy |
| 4 | Container hardening | **PASS** | `Priv=false ReadonlyRoot=true User=101:101 Ports=[] CapDrop=[ALL] Mem=192m Pids=128 Mounts=0`, network `internal=true` |
| 5 | Dashboard UI/UX (enterprise SIEM look, stats, charts) | **PASS** | 1,316 events; 132 fail / 834 success; donut + bar charts render at correct height |
| 6 | Event Explorer (filters + pagination) | **PASS** | `?src=…&res=Failure` → "77 matching events", "Page 1 of 4" |
| 7 | Dataset self-consistency (answer key == events == evidence per instance) | **PASS** | verified inside one `build()`: all three agree |
| 8 | Evidence downloads (4 files) | **PASS** | `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, **no flag in any file** |
| 9 | Investigation — 7 server-validated questions | **PASS** | all 7 "Verified" after correct submission |
| 10 | Answer validation (wrong / partial) | **PASS** | 6/7 correct → flag hidden, report 403; all-or-nothing gating |
| 11 | Flag revealed only after fully-correct investigation | **PASS** | flag absent on every page until solved |
| 12 | Flag submission (Academy API) | **PASS** | wrong→`accepted:false`/0 XP; correct→`accepted:true`/+100 |
| 13 | XP allocation exactly once | **PASS** | re-submit → `awarded:0`, `already_completed:true`, xp stays 100 |
| 14 | Incident report gating | **PASS** | `/report.json`+`/report.txt` 403 before solve, 200 after; data matches evidence |
| 15 | No answer-key / flag leak (pages, API, evidence) | **PASS** | 0 occurrences across all student-facing surfaces |
| 16 | Multiple instances / isolation | **PASS** | 2 users → distinct flags (`…868022` ≠ `…765436`), distinct incidents; cross-session flag rejected |
| 17 | Lifecycle / cleanup | **PASS** | `/session/stop` → container + route removed, proxy 404; expiry auto-removes; **no orphans** |
| 18 | Regression (full suite) | **PASS** | 510 passed; m44 unit tests 10/10; 2 failures are pre-existing & unrelated (`test_mission2` SSRF, `test_mission10` XSS) |
| 19 | m44 docker integration tests | **PARTIAL** | pass in isolation; flaky **only** in this shared-daemon setup — see note |

---

## The solved instance (live, browser-driven)

- Host: `soc-01-3988.127.0.0.1.nip.io:8088`  Flag: `YOJO_SOC_BRUTEFORCE_868022`
- Derived purely from student-facing evidence/dashboard:
  - Source IP **203.0.113.172** (TEST-NET-3, the clear outlier: 77 failed logins vs ≤3 for anyone else)
  - Targeted account **karan.pillai**, affected server **YOJO-DB-01**
  - **77** failed attempts, start **2026-02-21 02:43:10**, attacker **authenticated: yes**
  - Containment **(a)** block IP + disable/reset account + review logs
- All 7 submitted through the on-page form → "Your findings match the incident. Flag revealed below."
- Report then downloadable and internally consistent (same IP/user/host/count/start).

## Note on #19 (docker integration tests)

`test_real_lab_investigation_and_flag` intermittently fails with `cont.reload()` → 404
NotFound. Root cause is **environmental, not a lab defect**: the reaper in `main.py:465`
removes any `yojo`-labelled container whose session id is not an active row in the API DB.
The docker tests create containers *directly* (bypassing the DB), so the **separately
running production API server's 30-second reaper** deletes the test container mid-run.
In production this cannot happen — `/session/start` inserts the session row as `'starting'`
*before* the container is created (`main.py:390`), so the id is always in the reaper's
`active` set. The same test passes cleanly when run without a competing API server, and the
real student workflow it simulates was fully verified live through the browser (rows 9–14).

---

## Final verdict

### ✅ PRODUCTION READY

The complete live student workflow was verified end-to-end against running containers:
registration → launch → hardened container → dashboard/Event Explorer → evidence download →
7-question server-side investigation → flag reveal → Academy flag submission → **100 XP
awarded exactly once** → incident report unlock → session stop with full container/route
cleanup and **no orphans**. Isolation across concurrent student instances holds, no flag or
answer key leaks on any student-facing surface, and the full regression suite shows no
SOC-01-induced failures. The only non-PASS (row 19) is a test-harness/reaper interaction in
this shared Docker daemon, explained above, with no impact on the shipped product.
