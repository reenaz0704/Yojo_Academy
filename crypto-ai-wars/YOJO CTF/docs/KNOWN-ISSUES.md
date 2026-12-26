# Known Issues & Open Items — Crypto AI Wars

Honest list of what is not done, partial, or deferred. Severity: 🔴 blocker ·
🟠 important · 🟡 minor / config.

## External dependencies (blocked)
- ⛔ **Official logos** — Yojo Solutions & Vignan. Placeholders in
  `frontend/public/brand/`. Drop real assets with the same filenames (or update
  `EntryAnimation.tsx` / `Footer.tsx`). Do not recolor/distort.
- ⛔ **Production SMTP** — email verification/reset work via a local file outbox
  (`EMAIL_OUTBOX_DIR`). Set `SMTP_HOST`/`SMTP_USER`/`SMTP_PASSWORD`/`SMTP_FROM`
  for real delivery. Until then, do not claim production email delivery.
- ⛔ **VPS + domain** — deploy config is complete; no deployment performed.

## Partial / not implemented
- 🟠 **Load testing to 1000 users** — a staged local run was done
  (see PERFORMANCE-REPORT.md). Do NOT claim a VPS participant ceiling; re-run on
  the real VPS. In-process rate limiter + SSE bus are single-replica; for
  multi-replica scale move them to Redis.
- 🟠 **Rich investigation/crypto workspaces** (spec §22–23) — the challenge page
  provides evidence download + notes + submission; embedded viewers (log table,
  frequency analysis, hex view) are not built. Challenges are solvable with
  standard tools (CyberChef, Wireshark, hashcat), which they assume.
- 🟡 **Admin challenge CRUD UI** — challenges are authored in the private
  `challenges/` tree and applied via `seed_challenges`; the admin UI does
  publish/lock/unpublish and shows solve rates, but not full in-browser
  create/edit of flags/evidence. This is the safer model (flags never touch the
  browser) and is intentional.
- 🟡 **Notifications UI** — toast/center is minimal; the API + SSE signals exist.
- 🟡 **AI assistance** (spec §24) — config flag + policy only; no provider wired,
  off by default, must stay off during the final competition.
- 🟡 **Email verification not enforced** by default to avoid event lockouts
  (`REQUIRE_EMAIL_VERIFICATION=false`).
- ❌ **Per-participant challenge containers** (spec §31) — intentionally not used;
  challenges rely on downloadable evidence (the spec permits this).

## Before the live event (recommended)
- Run `pip-audit` / `npm audit` / image scan and bump patched bases.
- Verify a DB restore drill into a throwaway DB.
- Manual UI pass per `docs/READINESS_CHECKLIST.md` on desktop + mobile, light + dark.
- Re-run the security probes against the deployed instance.
