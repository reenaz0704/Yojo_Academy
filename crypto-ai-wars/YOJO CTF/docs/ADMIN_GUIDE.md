# Administrator Guide — Crypto AI Wars

## Accounts
Create/promote an admin:
```bash
docker compose exec backend python -m scripts.init_admin --email you@org.com --name "Organizer"
```
Log in at `/login`, then open `/admin`.

## Competition lifecycle
The competition has one authoritative state. Use the **Competition controls** on
`/admin` (or `POST /api/admin/competition/<action>`):

| Action | Effect |
|---|---|
| `start` | Phase → active; sets start time; **locks team membership**. Submissions open. |
| `pause` | Phase → paused. Submissions blocked; clock effectively held. |
| `resume` | Phase → active again. |
| `end` | Phase → ended. Submissions blocked. |
| `freeze` / `unfreeze` | Freeze the public scoreboard at "now" (hidden updates don't leak). |
| `publish-results` | Phase → results published; scoreboard becomes public/final. |

Registration is open while the phase is *upcoming* or within the configured
registration window, and closes automatically once the competition is active.

## Timing
Set `registration_opens_at`, `registration_closes_at`, `starts_at`, `ends_at`
via `POST /api/admin/config` (ISO-8601, UTC). Times are stored in UTC and shown
to participants in `EVENT_TIMEZONE` (default Asia/Kolkata). The countdown is
server-authoritative — browsers sync to server time.

## Challenges
- Seeded from `challenges/` (`scripts.seed_challenges`). Edit a `challenge.yaml`,
  re-seed, and it updates in place. Flags are re-hashed to HMAC digests; plaintext
  never lands in the DB.
- On `/admin` you can **publish / lock** each challenge. Only `published`
  challenges are visible and submittable.
- **Scoring (default):** easy 100 (×3), medium 250 (×3), hard 500 (×3), extreme
  950 (×1) = 3500. First-blood bonus is **0 by default** (keeps the 3500 max);
  raise it via config if you want bonus points.

## Hints
Configured per challenge in the manifest (`hints: [{body, cost}]`). A hint's cost
is deducted **once** per competitor and is capped so a challenge can never go
negative. Disable hints globally via config (`hints_enabled=false`).

## Participants & integrity
- `/api/admin/participants` lists registrants; suspend/reactivate via
  `POST /api/admin/participants/<id>/{suspend|reactivate}`.
- Monitoring signals (repeated wrong submissions, rate-limit hits) are **review
  signals, not proof**. Review before any disqualification.
- All config/control/account actions are written to an **audit log**
  (`/api/admin/audit`).

## Exports
`/api/admin/export/participants` and `/api/admin/export/scoreboard` return CSV,
sanitized against spreadsheet formula injection.

## AI assistance
Disabled by default and ships off. If enabled later, it must never access flags,
solutions, verification secrets, or other participants' data, and must be **off
during the final competition**. Communicate the AI policy to participants.
