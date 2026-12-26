# Security Report — Crypto AI Wars

Scope: the application code and the locally-running authorized stack
(`compose.yaml`). Testing was performed only against this environment. External
pen-testing of a deployed instance is out of scope until the VPS exists and is
authorized.

Severity: 🔴 high · 🟠 medium · 🟡 low · ✅ control verified.

## Controls verified (live probes, this environment)
| Area | Check | Result |
|---|---|---|
| Security headers | CSP `default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Request-ID` | ✅ all present on responses |
| AuthN required | `/api/dashboard`, `/api/challenges`, `/api/auth/me` unauthenticated | ✅ 401 |
| Admin authz | `/api/admin/overview` unauthenticated | ✅ 401; as participant → 403 (E2E) |
| Evidence access | `/api/challenges/CR-001/evidence/1` unauthenticated | ✅ 401 |
| SQL injection | `' OR 1=1 --` in login email | ✅ 422 (rejected), no 500; all DB access is parameterized via SQLAlchemy ORM |
| CSRF | cookie-auth mutation without `X-CSRF-Token` | ✅ 403 (verified in pytest + E2E) |
| Flag secrecy | flag string in `/api/challenges/<code>` and submit responses | ✅ never present; stored only as HMAC-SHA256 digest |
| Duplicate score / race | repeated correct submit; first-blood uniqueness | ✅ `uq_solve` + `uq_first_blood_challenge` (pytest) |
| Rate limiting | login + submit sliding windows | ✅ implemented (`core/ratelimit.py`); login lockout + submit cap |
| Secret management | hardcoded secrets scan in `backend/app` | ✅ none; all via env, `.env.example` placeholders only; startup refuses weak secrets in prod |
| Non-root containers | backend process uid | ✅ 10001 (frontend 10001) |
| DB isolation | Postgres host publishing; network | ✅ not host-published; on `internal: true` network (no egress) |
| Session security | HttpOnly + Secure + SameSite=Lax cookies; jti; server-side revocation | ✅ revoked on logout and password reset (pytest + E2E) |
| XSS | reflected/stored script in user-controlled fields (notes, names, announcements) | ✅ React escapes all interpolated text; no `dangerouslySetInnerHTML` anywhere; the briefing bold renderer wraps plain text only (no HTML). CSP `default-src 'none'` blocks inline/injected script as defense-in-depth |
| File download / path traversal | evidence endpoint | ✅ attachment id is an integer bound to the published challenge; the stored path is server-authored and re-resolved inside `EVIDENCE_DIR`; auth required (401 unauth). Download returns bytes (E2E) |
| File upload | participant-supplied files | ✅ N/A by design — there is **no** user file-upload surface; evidence is author-supplied and served read-only. Nothing to exploit |
| CSV export injection | admin CSV exports | ✅ `_csv_safe` prefixes formula-trigger characters (`= + - @`) so a crafted name/team can't execute in a spreadsheet |
| Password storage | PBKDF2-SHA256, per-user salt, 600k iterations | ✅ `security/crypto.py` |

## Access-control design (reviewed)
- Every protected route derives the user from the verified session token's `jti`
  matched against a non-revoked, unexpired `AuthSession` row — never from the
  request body.
- **IDOR:** investigation notes and submissions are keyed by the caller's
  `competitor_key`; the evidence route validates the attachment belongs to the
  requested published challenge and resolves the stored path **inside**
  `EVIDENCE_DIR` (path-traversal guard). Admin routes gated by `require_admin`.
- **Path traversal:** evidence paths are server-authored (set by the seeder) and
  re-validated to resolve within the evidence root; participant input selects
  only an integer attachment id, never a path.

## Findings
- 🟡 **Rate limiter is in-process (single replica).** Correct for a single
  backend replica. If scaled horizontally, move the limiter + SSE bus to Redis,
  or the limits are per-replica. Tracked in KNOWN-ISSUES.
- 🟡 **Email verification not enforced by default** (`REQUIRE_EMAIL_VERIFICATION=false`)
  to avoid lockouts at an on-site event. Set true if you require verified email
  before submissions. The flow itself is implemented and tested.
- 🟡 **CORS** allows the configured `PUBLIC_ORIGIN` (and extras) with credentials.
  Keep `PUBLIC_ORIGIN` exact in production; do not widen to `*`.
- 🟢 **Dependency CVEs:** versions pinned to patched releases at build time.
  Re-scan (`pip-audit`, `npm audit`, image scan) immediately before public
  deployment and bump base images; this was not run in this environment.

## Remediation status
No confirmed high/medium vulnerabilities open. The 🟡 items are
configuration/scale notes with documented guidance, not defects. Re-run this
report against the deployed instance before the live event.
