# Completion Report — Crypto AI Wars

**Event:** Crypto AI Wars — Yojo Solutions × Vignan Institute of Engineering
**Date of this report:** 2026-12-11
**Scoring (final, confirmed):** Easy 3×100 · Medium 3×250 · Hard 3×500 ·
Extreme 1×950 = **3500 max**. First blood = **recognition only, no bonus**.

This report states only what was actually built and verified in this authorized
local environment. Nothing was deployed to the VPS.

## What was delivered
A complete, self-hostable CTF platform: Next.js 14 frontend, FastAPI backend,
PostgreSQL 16, Docker Compose with optional Traefik + backup, 10 authored
challenges, live scoreboard, teams, full auth (incl. email verification +
password reset), and an admin console.

## Verification (all run in deploy-baseline containers)
| Check | Result |
|---|---|
| Backend pytest | **13/13 pass** |
| Challenge verification (10 scripts, from participant evidence) | **10/10 pass** |
| Flag-leak scan (participant files) | **clean** |
| Playwright API E2E | **15/15 pass** |
| Playwright UI E2E (desktop + mobile, incl. authenticated flows) | **16/16 pass** |
| Next.js build | **15/15 routes** |
| Production images build + boot | **healthy** (backend 304 MB, frontend 224 MB) |
| Security probes (headers, authz, SQLi, CSRF, secrets, isolation, non-root) | **all pass, no open high/medium** |
| Load test (local, staged to 500 concurrent) | **0% errors** |

## Phase-by-phase
1. **Requirement traceability** → `docs/REQUIREMENTS.md`.
2. **Scoring** — confirmed 950/3500; first blood recognition-only
   (`first_blood_bonus=0`); no 1000/3550 references remain.
3. **Entry animation (Digital Alliance)** — pure CSS, ≤5 s, skip + Esc, once per
   session, reduced-motion aware, landing-only, no audio/libraries. E2E-verified.
4. **Auth completion** — email verification + forgot/reset password with
   configurable SMTP and a local file-outbox fallback that never claims real
   delivery; frontend pages + backend tests.
5. **Admin console** — tabbed, no placeholders (overview, competition config +
   lifecycle, challenges, participants, monitoring + review signals + audit + CSV).
6. **Challenge QA** — all 10 re-verified from participant artifacts →
   `private-authoring/CHALLENGE-QA.md` (private; git-excluded).
7. **E2E** — Playwright API + UI suites written and run (**31 passing**),
   covering register/login/logout, submit (wrong/correct/duplicate/invalid),
   hints, scoreboard, pause/resume, **freeze/unfreeze**, **evidence download**,
   **session persistence**, **admin console render**, authz, flag secrecy,
   responsive (desktop+mobile), theme, and the entry animation.
8. **Security audit** → `docs/SECURITY-REPORT.md`.
9. **Load test** → `docs/PERFORMANCE-REPORT.md` (local indicator, not a VPS claim).
10. **Prod builds + VPS readiness** — images build/boot healthy; deploy config,
    backup/restore, Traefik reference, readiness checklist in place.
11. **Docs** — ARCHITECTURE, UI-UX-AUDIT, SECURITY-REPORT, TEST-REPORT,
    PERFORMANCE-REPORT, KNOWN-ISSUES, REQUIREMENTS, STATUS, this report.

## Bugs found and fixed during finalization
1. **`/api` proxy 500 without Traefik** — `BACKEND_ORIGIN` not baked into the
   Next standalone build → `localhost:8000` → ECONNREFUSED; also broke the
   client 401 auth-redirect. Fixed via build arg.
2. **Backend had no healthcheck** — added `/readyz` healthcheck; frontend now
   waits for backend `service_healthy`.
3. **Frontend healthcheck IPv6 mismatch** — used `localhost` (→ `::1`) while the
   server binds IPv4; container reported unhealthy though it served fine. Fixed
   to `127.0.0.1`.
4. **Mobile nav clipping** — top bar had no responsive rule; theme toggle/auth
   were pushed off-screen on phones. Fixed (wrap under 640 px).
5. **API client crashed on non-JSON error bodies** — hardened to preserve HTTP
   status in `ApiError`.
6. **Landing copy** — double periods and an overstated "in-browser workspaces"
   claim; corrected to accurate copy.
7. **Flag-leak hardening** — the generated QA report (contains every plaintext
   flag) is now git-excluded alongside solutions.
8. **Challenge briefing markdown** — `**bold**` rendered as literal asterisks;
   fixed with a safe inline-bold renderer (verified).
9. **Form accessibility** — labels weren't linked to inputs; added `htmlFor`/`id`
   across all auth forms.

## What is NOT done (needs you) — see KNOWN-ISSUES.md
- Official Yojo/Vignan **logos** (placeholders in place).
- Production **SMTP** credentials (local outbox until then).
- **VPS details + explicit authorization** (nothing deployed).
- Re-run the **load test on the VPS** before quoting a participant ceiling.
- Optional: richer in-browser investigation viewers; in-browser challenge CRUD;
  team-mode E2E; formal WCAG accessibility pass.

## Pre-event checklist (short)
1. Add real logos; set `SMTP_*`; fill `.env` secrets (≥32 chars).
2. On the VPS: `docker compose up -d --build`, seed, create admin, point DNS,
   confirm Let's Encrypt.
3. Re-run security probes + load test against the VPS.
4. Manual dry run via `docs/READINESS_CHECKLIST.md` (desktop + mobile).
5. Keep `challenges/` and `private-authoring/` in a **private** repo only.
