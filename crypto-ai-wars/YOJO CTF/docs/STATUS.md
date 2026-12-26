# Implementation Status — Crypto AI Wars

Honest status of the build. "Tested" means I actually ran it in this environment.

## Architecture summary
- **Backend** (`backend/app`): modular FastAPI — `routers/` (auth, teams,
  challenges, submissions, scoreboard+SSE, dashboard, admin), `services/`
  (competition state, scoring ledger, scoreboard ranking, event bus),
  `models/` (full relational schema), `security/` (PBKDF2 hashing, signed
  revocable session tokens, HMAC flag digests, CSRF, deps), `core/` (config,
  DB, rate limiter). Alembic baseline migration from the ORM metadata.
- **Scoring** is an append-only `ScoreEvent` ledger; totals are `SUM(points)`.
  `uq_solve` makes duplicate scoring impossible; `uq_first_blood_challenge`
  makes first blood race-safe; hint penalties are charged once and capped.
- **Frontend** (`frontend/`): Next.js 14 App Router, custom Retro Blue CSS
  design system (tokens, light/dark, sharp buttons with offset shadows, retro
  grid), pages for landing, about, rules, login, register, dashboard, arena,
  challenge workspace, scoreboard (live via SSE), and an admin console.
- **Infra**: Compose stack (postgres private, backend, frontend, optional
  Traefik + backup), non-root images, health checks, `.env`-driven secrets.

> **Finalization pass (2026-12-11):** auth completion, admin console, E2E,
> security audit, load test, UI/UX audit and the full doc set are now done and
> verified. See the per-area reports in `docs/` and `COMPLETION-REPORT.md`.

## Completed & tested
- [x] Backend `pytest` suite — **13/13 pass** (auth, flag format + validation,
      idempotent scoring, hint penalty charged once & capped, first-blood
      uniqueness, phase gating, flag secrecy, **email verification + password
      reset** with token binding, session revocation and no user enumeration).
- [x] **Email verification + password reset** implemented end-to-end: configurable
      SMTP with a local file-outbox fallback that logs "NOT delivered" and never
      claims real delivery (set SMTP_* for production). Routes + frontend pages
      (`/verify-email`, `/forgot-password`, `/reset-password`) + tests.
- [x] **Admin console** complete: tabbed UI (Overview, Competition config +
      lifecycle controls, Challenges publish/lock, Participants suspend/reactivate
      + CSV, Monitoring: submissions / review-signals / audit) — no placeholders.
- [x] **Playwright E2E — 31/31 pass**: 15 API-flow + 16 UI (desktop + mobile),
      incl. evidence download, freeze/unfreeze, logout, session persistence and
      admin-console render. See TEST-REPORT.md.
- [x] **Authenticated UI screenshots** captured (participant dashboard, challenge
      arena, challenge detail/workspace, all 5 admin tabs) — 36 screenshots total.
- [x] **Security audit** (authorized local env) — all controls verified, no open
      high/medium findings. See SECURITY-REPORT.md.
- [x] **Staged load test** (local) — 0% errors to 500 concurrent. See
      PERFORMANCE-REPORT.md (not a VPS capacity claim).
- [x] **UI/UX audit** with 20 real screenshots (desktop+mobile, light+dark).
      See UI-UX-AUDIT.md. Entry animation (skip/Esc/once-per-session/reduced-motion)
      verified.
- [x] **Production images build and boot healthy** (backend 304 MB, frontend
      224 MB; all three services report healthy).
- [x] All **10 challenges** authored (manifests, synthetic evidence, private
      solutions, verification scripts). Each `verification.py` independently
      solves its challenge — **10/10 verified**. Leak scan: **no plaintext flag**
      in any participant file.
- [x] Distribution matches spec: 3 easy / 3 medium / 3 hard / 1 extreme;
      Threat Hunting ×5, Cryptography ×5; extreme (CR-005) is crypto+threat.
- [x] **Full-stack smoke test on PostgreSQL**: compose up → Alembic migrate →
      seed 10 → create admin → start competition → register → wrong flag
      (rejected) → correct flag (+points, first blood) → repeat (already solved,
      no double score) → extreme flag (+950) → CSRF guard (403 without token) →
      live scoreboard correct → flag absent from challenge detail.
- [x] **Frontend production build** (`next build`) succeeds; all 15 routes
      compile and type-check.
- [x] Deploy config: Dockerfiles (both), `compose.yaml`, Traefik labels +
      optional Traefik service, `.env.example`, entrypoint (wait-for-db +
      migrate + seed), backup/restore scripts, admin-init + seed scripts.
- [x] Docs: README, deployment, admin, participant, readiness checklist, status.

## Exercised end-to-end this pass
- [x] Frontend ↔ backend through a real browser (Playwright, desktop + mobile):
      landing/animation, theme, nav, forms, auth redirect, scoreboard.
- [x] Full competition flow through the API (Playwright): register → start →
      submit → hints → pause/resume → scoreboard → authz → flag secrecy.
- [ ] Team-mode flows (create/join/lock) — implemented and unit-reasoned; the
      individual path is E2E-covered. Add a team-mode E2E + manual pass before a
      team event.

## Remaining — external dependencies & optional enhancements (see KNOWN-ISSUES.md)
- [ ] Official Yojo/Vignan logos — placeholders in `frontend/public/brand/`;
      drop in real assets (same filenames). Do not substitute AI-generated logos.
- [ ] Production SMTP creds — email works via local outbox until SMTP_* is set.
- [ ] VPS details + authorization — deploy config complete; nothing deployed.
- [ ] Re-run load test on the real VPS before quoting any participant ceiling.
      In-process rate limiter + SSE bus are single-replica; move to Redis to scale out.
- [ ] Optional: richer in-browser investigation/crypto viewers (log table, hex,
      frequency analysis). Challenges are fully solvable with standard tools today.
- [ ] Optional: in-browser challenge CRUD (authoring stays in the private
      `challenges/` tree so flags never touch the browser — intentional).

## Deviations from the spec (with reasons)
- **Scoring is final at 950 points for the extreme challenge, 3500 max total**
  (confirmed by the organizer). Easy 100×3, Medium 250×3, Hard 500×3, Extreme
  950×1. **First blood is recognition only — no bonus points** (`first_blood_bonus`
  defaults to 0). All earlier "1000 / 3550" references have been removed.
- **Dependency versions** bumped to patched releases compatible with the stated
  baseline (e.g. FastAPI 0.115.6, SQLAlchemy 2.0.36, Next 14.2.15) per the
  spec's instruction to use patched versions.
- **Local Python is 3.14** on this machine (no pydantic-core wheels); all tests
  and the stack were therefore run in `python:3.12` containers — the deployment
  baseline — so results reflect the real runtime, not a local shim.

## Local startup
```bash
cp .env.example .env    # fill secrets
docker compose up -d --build postgres backend
docker compose exec backend python -m scripts.init_admin --email admin@example.com --name Admin
cd frontend && npm i && BACKEND_ORIGIN=http://localhost:8000 npm run dev
```

## Production
`docs/DEPLOYMENT.md`. Do not deploy to the real VPS until server details and
explicit authorization are provided.
