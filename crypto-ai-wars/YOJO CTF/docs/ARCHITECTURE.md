# Architecture — Crypto AI Wars

## Topology
```
Participants ──HTTPS──> Traefik v3.6 ──> Next.js 14 (frontend, :3000)
                             │
                             └────────> FastAPI (backend, :8000, /api /healthz /readyz)
                                             │
                                             └──> PostgreSQL 16  (private network, not published)
```
Only Traefik is published (80/443). `frontend` and `backend` share the
`caw-public` network; `postgres` is on `caw-internal` (`internal: true`, no
egress, no host port). Same public origin for app + API (`/api` routed to
backend) so cookies are same-site.

## Backend (`backend/app`)
- **`core/`** — `config.py` (env settings + production-secret validation),
  `database.py` (engine, session, `utcnow`/`aware` helpers), `ratelimit.py`
  (in-process sliding window).
- **`models/`** — full relational schema (users, auth_sessions, teams,
  competition, categories, challenges, attachments, challenge_flags, hints,
  hint_usage, flag_submissions, challenge_solves, first_bloods, score_events,
  announcements, notifications, investigation_notes, audit_logs).
- **`security/`** — `crypto.py` (PBKDF2 hashing, HMAC flag digests, signed
  session tokens with jti, CSRF, purpose tokens), `deps.py` (auth/authz
  dependencies, `competitor_key`).
- **`services/`** — `competition.py` (phase/timer resolution), `scoring.py`
  (ledger writes, solve/hint logic), `scoreboard.py` (ranking), `events.py`
  (SSE bus), `mailer.py` (SMTP + local fallback).
- **`routers/`** — `auth`, `teams`, `challenges`, `submissions`, `scoreboard`
  (+ SSE + status + announcements), `dashboard` (+ notifications), `admin`.
- **`main.py`** — app wiring, CORS, security-headers middleware, health/ready,
  startup secret validation + competition bootstrap.

## Key decisions
- **Scoring is an append-only ledger (`score_events`).** A competitor's total is
  always `SUM(points)`; solves, hint penalties and admin adjustments are rows.
  This keeps totals auditable and reconcilable. `uq_solve` and
  `uq_first_blood_challenge` push correctness (no double scoring, single first
  blood) down to DB constraints, so they hold under concurrency on PostgreSQL.
- **Flags are never stored or returned in plaintext.** A challenge's accepted
  flag is `HMAC-SHA256(FLAG_SECRET, "<code>:<normalized_flag>")`; submission
  verification recomputes and compares constant-time.
- **Competitor identity** is a `competitor_key`: `t:<team_id>` in team mode,
  else `u:<user_id>`. All scoring/notes/submissions key on it, so switching
  individual↔team mode needs no scoring-logic changes.
- **Server-authoritative time/phase.** Phase transitions are derived server-side
  from UTC timestamps with admin overrides (pause/end win over the clock).
- **Sessions** are signed, expiring tokens carrying a `jti` matched to a DB
  `auth_sessions` row, enabling revocation (logout, password reset).
- **Realtime** uses SSE (`/api/events`) for scoreboard-dirty/solve/first-blood/
  announcement/phase signals; the scoreboard route recomputes with the freeze
  cutoff so frozen boards never leak hidden ranking via the stream.
- **No unnecessary infra.** Single backend process group; Redis/containers are
  optional and only introduced if load testing justifies them.

## Frontend (`frontend`)
Next.js 14 App Router, custom CSS design system (`app/globals.css`, Retro Blue
tokens + light/dark), `lib/api.ts` (credentialed fetch + CSRF), shared `Nav`,
`Footer`, `Countdown`, `EntryAnimation` components, pages for landing, about,
rules, auth (login/register/forgot/reset/verify), dashboard, arena, challenge
workspace, scoreboard, admin. Builds to a standalone server image.

## Data & migrations
Alembic baseline (`0001_initial`) creates the schema from ORM metadata; further
changes via `alembic revision --autogenerate`. Evidence files are copied by the
seeder from the private `challenges/` tree into a served volume; only HMAC flag
digests enter the DB.
