# Test Report — Crypto AI Wars

All tests run in containers matching the deploy baseline (`python:3.12-slim`,
`node:20-alpine`, `mcr.microsoft.com/playwright`), against a real PostgreSQL 16.
Last run: 2026-12-11.

## Summary
| Suite | What it covers | Result |
|---|---|---|
| Backend unit/integration (pytest) | auth, scoring ledger, hints, phases, CSRF, email verify + password reset | **13 / 13 pass** |
| Challenge verification (10 scripts) | each flag re-derived from participant evidence only | **10 / 10 pass** |
| Flag-leak scan | no plaintext flag in any `participant/` file | **clean** |
| Playwright API E2E | full competition flow through the API | **15 / 15 pass** |
| Playwright UI E2E (desktop + mobile) | landing/animation, theme, nav, forms, auth redirect, responsive, logout, session persistence, admin render | **16 / 16 pass** |
| Production image builds | backend + frontend images build and boot | **pass** (304 MB / 224 MB) |
| Next.js build | all 15 routes compile | **pass** |

Total automated checks green: **54 passing** (13 pytest + 10 verifications + 31 Playwright E2E), plus build + leak gates.

## Backend (pytest) — 13 tests
Auth (register/login/logout/me, duplicate email), session revocation, flag
submit (correct/incorrect/duplicate/invalid-format), full-points scoring, hint
penalty charged once and capped, first-blood uniqueness, phase gating, CSRF
enforcement, email verification + password reset (token binding, session
revocation on reset, no user enumeration).

## E2E — Playwright (31 tests)
**API project (15):** register during open registration · admin login + start ·
wrong→correct→duplicate submit with correct points · invalid flag format ·
CSRF required for cookie auth · hint charged once (score math verified) ·
scoreboard reflects solves · pause blocks / resume restores submissions ·
participant blocked from admin endpoints · flag never present in challenge detail ·
**evidence download returns file bytes · session persists across requests ·
admin freeze/unfreeze toggles scoreboard frozen flag · logout revokes session.**

**UI project (16 = 7 × desktop+mobile on ui.spec, + 3 chromium ui-auth):**
landing renders + entry animation skippable · animation dismissed with Escape ·
theme toggle light/dark · nav reaches scoreboard/rules/about · registration form
fields present · `/dashboard` redirects to `/login` when unauthenticated ·
scoreboard usable on mobile with no horizontal overflow · **admin login + admin
console renders (all 5 tabs) · session persists across page reload · logout ends
session and protected pages redirect to login.**

Authenticated pages were additionally captured as screenshots (dashboard, arena,
challenge detail, all admin tabs) — see UI-UX-AUDIT.md.

## Bugs found and fixed during this testing pass
1. **`/api` proxy 500 without Traefik** — `BACKEND_ORIGIN` was unset, so Next's
   build-time rewrite fell back to `localhost:8000` → ECONNREFUSED → 500. This
   also broke the client's 401-based auth redirect. Fixed by baking
   `BACKEND_ORIGIN` as a build arg pointing at the backend service.
2. **Mobile nav clipping** — the top bar had no responsive rule; on phones the
   theme toggle/auth buttons were pushed off-screen. Fixed with a wrap rule
   under 640 px (verified in the mobile screenshot).
3. **API client crashed on non-JSON error bodies** — `JSON.parse` of a non-JSON
   error (e.g. a proxy 500) threw instead of surfacing the status. Hardened to
   wrap the body and preserve the HTTP status in `ApiError`.
4. **Landing copy** — double period ("board..", "workspaces..") and an
   overstated "in-browser workspaces" claim; rewritten to accurate copy.
5. **Challenge briefing markdown** — `**bold**` rendered as literal asterisks;
   added a safe inline-bold renderer (verified `<strong>` renders, no literal `**`).
6. **Form accessibility** — `<label>`s weren't linked to their inputs; added
   `htmlFor`/`id` across login, register, forgot-password, reset-password.

## How to re-run
```bash
# Backend unit/integration
docker run --rm -v "$PWD/backend":/app -w /app python:3.12-slim \
  bash -c "pip install -q -r requirements.txt pytest 'httpx<0.28' && python -m pytest -q"

# Challenge verification + leak scan
for c in TH-001 TH-002 CR-001 TH-003 CR-002 CR-003 TH-004 TH-005 CR-004 CR-005; do
  python3 private-authoring/$c/verification.py; done

# E2E (stack up first): see frontend/playwright.config.ts
#   API:  BASE_URL unused; API_URL=<backend>  npx playwright test --project=api
#   UI:   BASE_URL=<frontend>                 npx playwright test --project=chromium --project=mobile
```

## Not automated (do before the event)
- Manual click-through of the admin console actions against live data
  (publish/lock, suspend/reactivate, config save, announcement) — API paths are
  covered; the forms were visually verified.
- Full accessibility pass (keyboard + screen reader) — basic semantics/labels in
  place; a formal WCAG audit is recommended.
