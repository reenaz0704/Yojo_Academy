# Crypto AI Wars

**Yojo Solutions × Vignan Institute of Engineering**
Intelligent Threat Detection & Cryptography Challenge — *Hunt the Threat. Break the Cipher. Capture the Flag.*

A production-oriented Capture The Flag competition platform: Jeopardy-style board,
server-side flag validation, an append-only scoring ledger, a live scoreboard,
team support, and an administrative console. Ten challenges across **Threat
Hunting** and **Cryptography** (3 easy · 3 medium · 3 hard · 1 extreme = 3500 pts).

## Stack
- **Frontend:** Next.js 14 (App Router) · React 18 · TypeScript · custom CSS design
  system (Retro Blue), no UI framework · Lucide icons.
- **Backend:** Python 3.12 · FastAPI · SQLAlchemy 2 · Pydantic 2 · Alembic.
- **Database:** PostgreSQL 16 (authoritative; scoring is a transaction-safe ledger).
- **Infra:** Docker · Docker Compose · Traefik v3.6 · Let's Encrypt.

## Layout
```
backend/            FastAPI app (routers, services, models, security), tests, Alembic
frontend/           Next.js 14 app (Retro Blue design system + pages)
challenges/         PRIVATE authoring tree: manifests + plaintext flags + evidence
private-authoring/  Generator, per-challenge solution.md + verification.py
deploy/             backup/restore scripts, Traefik reference
docs/               Deployment, admin, participant guides, readiness checklist, status
compose.yaml        Full stack
.env.example        Environment template (copy to .env; never commit real secrets)
```

> **Security note:** `challenges/` contains plaintext flags and is the *private*
> authoring source. Keep it in a private repo. The seeder stores only HMAC flag
> **digests** in the database and copies participant evidence to a served volume.
> Plaintext flags and `private-authoring/` never reach participants.

## Quick start (local, no TLS)
```bash
cp .env.example .env            # then fill secrets: openssl rand -hex 32
# For local HTTP set COOKIE_SECURE handling via docs/DEPLOYMENT.md
docker compose up -d --build postgres backend
docker compose exec backend python -m scripts.init_admin --email admin@example.com --name "Admin"
```
Frontend dev (talks to the backend via the Next proxy):
```bash
cd frontend && npm install && BACKEND_ORIGIN=http://localhost:8000 npm run dev
```

## Production
See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**. One-liner once `.env` and DNS are ready:
```bash
docker compose --profile with-traefik up -d --build
```
(Reuse an existing VPS Traefik by omitting the profile — see the guide.)

## Verification done
- Backend engine: `pytest` suite (auth, flag validation, idempotent scoring,
  hint penalty cap, first-blood uniqueness, phase gating, flag secrecy) — **9/9 pass**.
- All 10 challenges: each has a `verification.py` that independently solves it —
  **all 10 verified**, no plaintext flag present in any participant file.
- Full stack smoke test on PostgreSQL: migrate → seed 10 → register → start →
  correct/incorrect/idempotent/extreme submissions → CSRF guard → live scoreboard.
- Frontend: `next build` succeeds, all 12 routes compile and type-check.

See **[docs/STATUS.md](docs/STATUS.md)** for the full status, deviations, and what remains.

## Flags
Format: `CAW{...}`. Flags are validated server-side via constant-time HMAC-SHA256
digest comparison. They are never shipped to the client, returned by the API, or
stored in plaintext.
