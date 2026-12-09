# Yojo Academy launch: security audit and deployment notes (9 Dec 2026)

## Summary

The NestJS backend was already built with most of the requested controls. The biggest real problems were the lab service, which had lost its Academy-only sign-in, and production email, which did not exist. Both are now fixed. Some items are flagged below instead of being changed today, because changing them could break the launch.

## What was checked and what was done

| Area | Finding | Action |
|---|---|---|
| Secrets in code | No real secrets in tracked files. `.env`, `.env.*`, keys and `mission-api/.env.academy-link` are gitignored. | Added `deploy/kvm2/.env.example` and `deploy/kvm4/.env.example`. Compose refuses to start when a required secret is missing. |
| Git history | I scanned both commits (incl. `origin/main`) for DB URLs, Razorpay/AWS/GitHub keys, private keys and `*_SECRET=` values. Only local dev values (`yojo_local_dev`) and test-only constants were found. | Nothing to purge. The KVM 2 DB/Redis passwords shared in chat were never in the repo, but they must still be **rotated**: generate new ones in `.env`. |
| Authentication | Cookie sessions (`__Host-` cookies, Secure), OTP for students, password + TOTP MFA for staff, argon2id hashing (64 MiB, t=3), session idle/absolute limits. | No change needed. |
| Authorization | Global deny-by-default `SessionGuard` (every route needs a session unless `@Public`), `@Roles`, a permission matrix with step-up MFA for admin routes (`PolicyGuard`), denials are audited. | No change needed. |
| CSRF | Double-submit token on every unsafe method. | No change needed. |
| Input validation | Global `ValidationPipe` (class-validator DTOs), 256 kB body limit, control characters stripped. | No change needed. |
| SQL | Prisma everywhere. Every raw query uses tagged templates (parameterized). No `$queryRawUnsafe`. | Production DB uses two roles: `yojo_owner` (migrations only) and `yojo_app` (row read/write only, no DDL, not a superuser). |
| Rate limiting | Redis sliding-window limits on OTP send/verify, staff login, password reset, CTF, checkout and webhooks, plus a per-user budget. | No change needed. |
| Payments | Razorpay webhook signature is checked on the raw body (constant-time). `UNIQUE(provider, event_id)` makes replays idempotent. Callback signature is verified. The test gateway is refused in production. | No change needed. Keys come from env. |
| CORS | Only `PUBLIC_APP_URL` was allowed. | Added an exact-match `CORS_ALLOWED_ORIGINS` allowlist (apex, www, api). The pages call the API on the same origin (`/api`), so CORS barely matters. www redirects to the apex. |
| Security headers | The API set nosniff, frame DENY, HSTS and referrer policy. The pages had no CSP. | API: added a production CSP (`default-src 'none'`), COOP and Permissions-Policy. Pages: nginx sends CSP, HSTS, frame-ancestors none and the rest (`deploy/frontend/nginx.conf`). |
| Debug / errors | Swagger is refused in production. Errors use problem+json with no stack traces. Dev demo routes answer 404 outside local. | Lab service: FastAPI `/docs` and `/openapi.json` are off when `MISSION_ENV=production`. Backend build no longer ships source maps. |
| Email | Production allowed only `MAIL_DRIVER=disabled`, so **no OTP emails would have been sent**. | Added a ZeptoMail adapter (`MAIL_DRIVER=zeptomail`, `ZEPTOMAIL_TOKEN`). |
| **Lab service identity** | **High.** The working copy of `mission-api/main.py` was an older file (21 Oct). It had lost the Academy-signed link and `MISSION_INTERNAL_ONLY`. In that state `/api/mN/auth` gives a token for **any email**, so anyone could act as any student and start labs. | Put back the committed version (HMAC-signed requests from the API only) and its test. Added `MISSION_ENV=production`, which forces internal-only mode and refuses to start without secrets. On KVM 4, Traefik also allows only KVM 2's IP. The older file is saved outside the repo. |
| Frontend | Two places fell back to `http://localhost:3000` for the Job Hunter API. | Changed to the same-origin `/api/v1`. |
| Exposed files | Backups, `yojo-backend-m1`, `.qa-local`, `mission.db`, `dist`, `openapi.json` are gitignored. | The frontend image copies only page files (`*.html/js/css`, assets, mascot video). No tests, scripts, docs, backend or lab sources go in. nginx blocks dotfiles, `.map`, `.md`, `.sql`, `.env` and `.zip`. `test-checkout-demo.jpg` is removed from the image. |
| Dependencies | `npm audit` (prod) found 17 issues. | Upgraded NestJS 11.2.7 to 11.2.12 (fixes multer and body-parser DoS), swagger 11.4.8 (js-yaml) and mammoth 1.13.1 (directory traversal), then ran `npm audit fix`. Type check and all 233 unit tests pass. `pip-audit` on the lab service found nothing. |

## Flagged: not fixed today (needs a decision or more time)

1. **Remaining npm advisories.** All need breaking major upgrades:
   - `tar`, `glob` and `canvas` come in through `unpdf` 0.12. The risk is at install/build time, not at runtime.
   - `zod` 3 has a memory DoS, but it only validates config and admin settings.
   - `effect` is pulled in by the `prisma` CLI.
   Plan: upgrade `unpdf` to 3 and `zod` to 4 after launch, with tests.
2. **CSP still allows `'unsafe-inline'` scripts.** The pages have inline `<script>` blocks. Moving them into files would let us drop it.
3. **Practice CTF flags are in the page source** (`index.html`, `YOJO{...}`). They are practice only and not ranked, but anyone can read them.
4. **Demo mode on portal pages.** Admin, trainer and academy pages show sample data with a "Demo data" banner when the visitor is not signed in. The data is fake, but it shows what the admin UI looks like. Consider redirecting to login in production.
5. **Practice mission cards** (`academy-mission1.js`) call the lab service directly. In production they now get 401/404 by design. The real missions go through the API. Hide those cards, or leave them showing "unavailable".
6. **Wildcard TLS for `*.labs`** needs a DNS-01 challenge through the DNS host's API. I could not confirm that Traefik/lego supports Hostinger DNS. If it does not, move the zone's DNS to Cloudflare (free) and set `LAB_DNS_PROVIDER=cloudflare`.
7. **Lab service's Docker access.** It goes through a filtered socket proxy (containers and networks only). Anyone who fully compromised the lab service could still start containers on KVM 4. Keep KVM 4 separate from all data, as planned.
8. **ZeptoMail.** The adapter follows ZeptoMail's v1.1 send API. Test with a real token before announcing (send yourself an OTP). If the account is not in the India data centre, change `ZEPTOMAIL_API_URL` to `https://api.zeptomail.com/v1.1/email`.
