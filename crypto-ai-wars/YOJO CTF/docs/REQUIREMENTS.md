# Requirement Traceability — Crypto AI Wars

Status legend: **✅ Completed & verified** · **🟡 Implemented, not fully verified** ·
**🟠 Partial** · **❌ Not implemented** · **⛔ Blocked (external dependency)**.

"Verified" = exercised in this environment (test, build, or live request), not
merely "code exists". Verification evidence lives in `docs/TEST-REPORT.md`,
`docs/SECURITY-REPORT.md`, `docs/PERFORMANCE-REPORT.md`, and the private
`private-authoring/CHALLENGE-QA.md`.

| # | Requirement | Status | Source files | Verification | Priority |
|---|---|---|---|---|---|
| 3 | Next.js 14 / React 18 / TS / plain CSS, no UI framework | ✅ | `frontend/*` | `next build` passes, no Tailwind/MUI | — |
| 3 | FastAPI / SQLAlchemy 2 / Pydantic 2 / Alembic / psycopg2 | ✅ | `backend/*` | pytest + live stack | — |
| 3 | PostgreSQL 16, persistent volumes, migrations, pooling | ✅ | `compose.yaml`, `core/database.py`, `alembic/` | live migrate+seed on PG | — |
| 4 | Traefik-only public exposure; PG/internal private | ✅ | `compose.yaml` (`internal: true`) | network topology | High |
| 5–8 | Retro Blue design system, light/dark, states, a11y | 🟡 | `app/globals.css` | build; full a11y audit pending | High |
| 9 | Co-branding Yojo × Vignan on key pages | 🟠 | `components/Footer.tsx`, landing | text branding present; **real logos ⛔** | High |
| 10 | Landing: hero, nav, 3-day timeline, categories, countdown | ✅ | `app/page.tsx` | live render | — |
| 11 | Registration (full field set), login, logout, session | ✅ | `routers/auth.py`, `app/register`,`app/login` | pytest + live | — |
| 11 | Email verification, forgot/reset password | ✅ (local) | `routers/auth.py`, `services/mailer.py` | tested via console mailer; **prod SMTP ⛔** | High |
| 11 | Teams: create/join (invite code)/leave, lock at start | 🟡 | `routers/teams.py` | logic reasoned; E2E pending | High |
| 11 | Configurable required fields / reg window | ✅ | `models.Competition`, `routers/auth.py` | live | Med |
| 12 | Exactly 10 challenges, 3/3/3/1, 3500 max | ✅ | `challenges/*` | manifest audit; QA report | — |
| 12 | Categories Threat Hunting + Cryptography, 5/5 split | ✅ | `challenges/*`, `scripts/seed_challenges.py` | manifest audit | — |
| 13–14 | Original realistic challenges, verified solutions | ✅ | `challenges/*`, `private-authoring/*` | 10/10 verification.py | High |
| 15 | Authoring structure + private flag material | ✅ | `challenges/`, `private-authoring/` | leak scan clean | High |
| 16 | Participant dashboard (rank, score, progress, categories) | ✅ | `app/dashboard`, `routers/dashboard.py` | live | — |
| 17 | Challenge arena: search/filter/sort, grid, states | ✅ | `app/challenges/page.tsx` | live render | — |
| 18 | Challenge detail: briefing, evidence, checksums, hints, notes, submit | ✅ | `app/challenges/[code]`, `routers/challenges.py` | live submit flow | — |
| 19 | Server-side flag validation, HMAC, constant-time, never exposed | ✅ | `security/crypto.py`, `routers/submissions.py` | pytest + live (flag absent) | Critical |
| 19 | Rate limits, duplicate-score & race prevention, server time | ✅ | `services/scoring.py`, `core/ratelimit.py` | pytest (idempotent, first-blood) | Critical |
| 20 | First blood recognition only, bonus disabled by default | ✅ | `models.Competition.first_blood_bonus=0` | pytest | High |
| 21 | Hint system: cost once, no negative, server-validated, disable-able | ✅ | `services/scoring.unlock_hint` | pytest (charged once, capped) | High |
| 22 | Threat hunting investigation workspace (rich viewers) | 🟠 | `app/challenges/[code]` | evidence+notes+submit done; embedded viewers not built | Med |
| 23 | Cryptography workspace (rich utilities) | 🟠 | `app/challenges/[code]` | same as above | Med |
| 24 | AI assistance, configurable, off by default, guardrails | 🟠 | `models.Competition.ai_assist_enabled` | flag + policy present; no provider wired (by design) | Low |
| 25 | Live scoreboard, podium, freeze, deterministic ranking, SSE | ✅ | `routers/scoreboard.py`, `services/scoreboard.py`, `app/scoreboard` | live SSE + ranking | High |
| 26 | Server-authoritative timer, phases, UTC/display tz | ✅ | `services/competition.py`, `components/Countdown.tsx` | live phase transitions | High |
| 27 | Notifications (toast + center, read/unread) | 🟡 | `routers/dashboard.py`, SSE | API done; UI center minimal | Med |
| 28 | Admin dashboard (overview, challenge/participant/competition mgmt, monitoring, exports, audit) | ✅ | `routers/admin.py`, `app/admin` | live controls; full UI breadth below | High |
| 29 | Full relational schema (all listed tables) | ✅ | `models/__init__.py` | migrate on PG | — |
| 30 | Auth/authz/app-protection/secret mgmt | ✅ | `security/*`, `main.py` | SECURITY-REPORT | Critical |
| 31 | Optional challenge container isolation | ❌ (by design) | n/a | challenges use downloadable evidence (spec permits skipping) | Low |
| 32–33 | VPS deploy config + deliverables | ✅ | `compose.yaml`, Dockerfiles, `deploy/`, `docs/DEPLOYMENT.md` | prod image builds verified | High |
| 34 | Backup/restore + verified restore | 🟡 | `deploy/backup.sh`,`restore.sh` | scripts present; scheduled restore drill pending | High |
| 35 | Load testing 50–1000 | ✅ (local) | `backend/scripts/loadtest.py` | 0% errors to 500 concurrent (PERFORMANCE-REPORT); **VPS re-run pending** | High |
| 36 | Observability: health, structured logs, request ids | ✅ | `main.py` (`/healthz`,`/readyz`, JSON logs, X-Request-ID) | live | Med |
| 37 | pytest backend tests | ✅ | `backend/tests` | 9/9 + added suites | High |
| 37 | Playwright E2E | ✅ | `frontend/e2e` | 24/24 pass (10 API + 14 UI desktop+mobile); see TEST-REPORT | High |
| 37 | Security tests | ✅ | SECURITY-REPORT + probes | probes run | High |
| 3 | Digital Alliance cinematic entry animation | ✅ | `components/EntryAnimation.tsx` | live render; **real logos ⛔** | Med |

## External dependencies (blocked until provided)
- ⛔ **Official Yojo Solutions & Vignan logo assets** — placeholders in place; drop
  real SVG/PNG into `frontend/public/brand/` and they render without code changes.
- ⛔ **Production SMTP credentials** — email works locally via a console/file
  mailer; set `SMTP_*` env to enable real delivery.
- ⛔ **VPS access + domain** — deploy config complete; no deployment performed.

See `docs/STATUS.md` for the narrative status and `docs/KNOWN-ISSUES.md` for open items.
