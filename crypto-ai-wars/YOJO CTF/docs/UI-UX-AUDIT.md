# UI / UX Audit — Crypto AI Wars

Method: the running stack was captured with Playwright across **desktop (1360×900)
and mobile (Pixel 7)**. Public screens (landing, scoreboard, login, register,
rules) were captured in **light and dark**; authenticated screens (participant
dashboard, challenge arena, challenge detail/workspace, and all five admin tabs)
were captured logged-in in dark. **36 screenshots** in
`frontend/e2e/screenshots/` (`<desktop|mobile>-<dark|light>-<page>.png`).
Interactive and authenticated flows are covered by the Playwright UI + API
suites (31 tests, see TEST-REPORT.md).

## Design refinement pass (2026-12-11) — "remove the AI-generated look"
A dedicated pass removed generic cyber-template decoration and replaced it with
intentional, handcrafted motion, per the design-direction brief.

**Removed:** the full-page retro grid background, the hero binary strip, and the
entry animation's digital grid, radar rings, scanning/connecting lines and heavy
glow. Backgrounds are now clean and solid.

**Added (GPU-friendly transform/opacity only, reduced-motion safe):**
- A distinctive **two-column hero** with a custom **shield emblem** (radar sweep
  for Threat Hunting + padlock for Cryptography), built from theme tokens, with a
  slow subtle float.
- **Staggered content reveal** on hero and cards; **card hover lift** with an
  accent edge; **retro buttons** with the existing offset-shadow movement.
- **Smooth light/dark transition** across surfaces.
- **Flag feedback:** a pixel-style success pop (`✔`) on correct, a shake on wrong.
- **Countdown** digit tick.
- A **"Replay intro"** button on the landing page.

**Entry animation reworked** into a clean brand-collaboration reveal: solid dark
background, both logos with names, a crisp electric-blue `×`, the collaboration
line, then **CRYPTO AI WARS** decoded **letter-by-letter** (AI in electric blue),
subtitle, tagline and a decorative (non-functional) progress bar. New files:
`components/EntryAnimation.css`, `components/OrganizerBranding.tsx`. Still ≤5s,
skip + Escape, once-per-session, reduced-motion aware, focus-managed, timers
cleaned up, landing-only. Verified via screenshots (`intro-reveal*.png`) and the
UI E2E (skip + Escape, both desktop and mobile).

> Note: two specs were supplied; the "remove AI-generated appearance" brief
> supersedes the earlier intro brief's grid/radar/line/particle elements, so
> those were intentionally **not** used.

## Verdict
The interface matches the intended **Retro Blue / Google-CTF-inspired** identity:
monospace display type, dark grid hero with a binary motif, sharp cards with
offset shadow, co-branded "Yojo Solutions × Vignan". It reads as a real
competition platform, is legible in both themes, and is responsive.

## Screens reviewed
| Screen | Desktop | Mobile | Light | Dark | Notes |
|---|---|---|---|---|---|
| Landing | ✅ | ✅ | ✅ | ✅ | Hero, countdown, Day 1–3, categories, how-it-works, co-brand footer |
| Scoreboard | ✅ | ✅ | ✅ | ✅ | Podium card, search, Live tag, per-category + first-blood columns |
| Login | ✅ | ✅ | ✅ | ✅ | Forgot-password link added |
| Register | ✅ | ✅ | ✅ | ✅ | All fields present and labeled |
| Rules | ✅ | ✅ | ✅ | ✅ | Scoring + conduct |
| Participant dashboard | ✅ | ✅ | — | ✅ | KPIs (rank/score/solved/first-blood/progress), phase tag |
| Challenge arena | ✅ | ✅ | — | ✅ | Filterable challenge grid with points/difficulty/solve state |
| Challenge detail / workspace | ✅ | ✅ | — | ✅ | Briefing, objective, evidence (SHA-256 + download), hints with costs, notes, submit |
| Admin — Overview | ✅ | ✅ | — | ✅ | KPIs + Top 10 |
| Admin — Competition | ✅ | ✅ | — | ✅ | Lifecycle controls + full config form + announcements (no placeholders) |
| Admin — Challenges | ✅ | ✅ | — | ✅ | Publish/lock/unpublish, solve rates |
| Admin — Participants | ✅ | ✅ | — | ✅ | Suspend/reactivate, CSV export |
| Admin — Monitoring | ✅ | ✅ | — | ✅ | Submissions, review signals, audit log |

## Entry animation (Digital Alliance)
Pure-CSS, no libraries, no audio. Plays **once per session** (sessionStorage),
honors **prefers-reduced-motion** (short fade), is **skippable** (Skip button +
Escape), and **never** appears over the live competition (landing only). Verified
in the UI E2E (skip + Escape) across desktop and mobile.

## Findings and resolutions
| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | 🟠 | Mobile top nav clipped the theme toggle / auth buttons off-screen (no responsive rule) | ✅ Fixed — wrap under 640 px; verified in `mobile-dark-landing.png` |
| 2 | 🟠 | `/dashboard` did not redirect unauthenticated users (caused by the `/api` proxy 500 bug) | ✅ Fixed — proxy target baked; redirect verified in UI E2E |
| 3 | 🟡 | Landing copy: double periods ("board..", "workspaces..") | ✅ Fixed |
| 4 | 🟡 | Landing claimed "in-browser threat & crypto workspaces" that aren't built | ✅ Fixed — now "work it in your own tools (CyberChef, Wireshark, hashcat)" |
| 5 | 🟡 | "Live ranking updates in real time" was appended to every how-it-works card, including non-ranking ones | ✅ Fixed — only on the scoreboard card |
| 6 | 🟡 | Challenge briefing showed literal `**markdown**` asterisks (not rendered) | ✅ Fixed — safe inline bold renderer; verified `<strong>` renders, no literal `**` |
| 7 | 🟡 | Form `<label>`s not programmatically linked to inputs (accessibility) | ✅ Fixed — `htmlFor`/`id` added across login, register, forgot-password and reset-password forms |

## Accessibility (quick pass — not a full WCAG audit)
- Buttons/toggles have `aria-label`s; the intro is a labeled `role="dialog"`
  with `aria-live`.
- Dark and light both render with readable contrast on primary text and the
  accent; verify the dimmed hint text against AA on the final palette.
- Forms use real `<label>`s. **Recommended before the event:** a formal keyboard
  + screen-reader pass and a contrast check on `--text-dim`.

## Remaining UX opportunities (non-blocking)
- The challenge workspace offers evidence download + notes + submit; richer
  in-page viewers (log table, hex, frequency analysis) are a future enhancement
  (tracked in KNOWN-ISSUES). Challenges are fully solvable with standard tools.
- Empty/loading states are already handled (scoreboard shows "No competitors on
  the board yet."; dashboards and tables use skeletons), so no change needed
  there.
