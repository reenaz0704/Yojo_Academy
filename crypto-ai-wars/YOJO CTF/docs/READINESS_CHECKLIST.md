# Pre-Event Readiness Checklist — Crypto AI Wars

## Secrets & config
- [ ] `.env` created; `SESSION_SECRET`, `FLAG_SECRET`, `CSRF_SECRET` are unique, ≥32 chars.
- [ ] `POSTGRES_PASSWORD` is strong; `.env` is not committed to git.
- [ ] `DOMAIN` + DNS record live; `ACME_EMAIL` set.
- [ ] `EVENT_TIMEZONE` correct (default Asia/Kolkata).

## Build & boot
- [ ] `docker compose up -d --build` brings up postgres (healthy), backend, frontend.
- [ ] `GET /readyz` returns `ready`; `GET /healthz` returns `ok`.
- [ ] HTTPS valid (Let's Encrypt issued) — no cert warnings.
- [ ] First admin created via `scripts.init_admin`; admin can log in.

## Challenges
- [ ] All 10 seeded (`/api/admin/challenges` shows 10) with correct points/difficulty.
- [ ] Each challenge independently solved from participant evidence (run `private-authoring/*/verification.py`).
- [ ] No plaintext flag appears in any `participant/` file (leak scan clean).
- [ ] `private-authoring/` and `challenges/*/challenge.yaml` are NOT in the public image/repo.
- [ ] Evidence downloads work and SHA-256 checksums match.

## Competition settings
- [ ] Registration window / start / end times set (UTC) and verified in the countdown.
- [ ] Individual vs team mode chosen; max team size set.
- [ ] Hints enabled/disabled as intended; first-blood bonus set (default 0).
- [ ] AI assistance OFF for the final competition.

## Dry run (staging)
- [ ] Register a test participant; confirm registration closes when competition starts.
- [ ] Submit a wrong flag (rejected), a correct flag (scores once), a repeat (no double score).
- [ ] Hint deduction charged once; challenge score never negative.
- [ ] Scoreboard updates live; freeze hides updates; publish-results makes it final.
- [ ] CSV exports open cleanly in a spreadsheet (no formula execution).
- [ ] Mobile + tablet layouts and light/dark both usable; keyboard navigation works.

## Backups
- [ ] Backup sidecar running (or manual backup scheduled).
- [ ] A restore verified into a separate test DB (row counts sane).
- [ ] Pre-event backup taken immediately before go-live.

## Operations
- [ ] Log access confirmed; no secrets/flags/tokens in logs.
- [ ] Rollback procedure understood (`docs/DEPLOYMENT.md` §8).
- [ ] Organizer contacts and an incident plan in place for the live window.

## Still recommended before a large public event
See `docs/STATUS.md` → "Remaining / recommended": load test at target
concurrency, and run the Playwright E2E + security test passes.
