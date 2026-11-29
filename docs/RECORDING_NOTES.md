# Recording notes — AURORA showpiece

## Resolution and setup

- Capture at **1440 × 900** (or 1920 × 1080 with the browser at 100% zoom). The app is responsive down to 390 px.
- Dark theme is the intended look for the signature visuals (theme control is in the global header). Light theme also passes contrast checks.
- Record the browser, not the terminal. Use presenter `H` to hide the control chrome for a clean frame; press `H` again to bring it back.

## Presenter shortcuts (desktop)

| Key | Action |
|---|---|
| `Space` | Play / pause the virtual clock |
| `→` | Jump to the next signal |
| `1` | Jump to 10:05 — the cooling fault |
| `2` | Jump to 10:35 — the approval |
| `3` | Jump to 11:40 — Wi-Fi degraded |
| `4` | Jump to 12:15 — the Career Fair conflict |
| `P` | Cycle persona |
| `T` | Cycle tenant |
| `H` | Hide / show the control chrome |
| `C` | Caption strip (off by default) |
| `?` | Key legend |
| `Esc` | Close the legend / opening / panel |

Shortcuts are ignored while focus is in an input, textarea, select or
contenteditable element. Click the page background once if a key does nothing.

## Deterministic reset and replay

1. Click **Reset** in the Demo bar (rewinds to 07:00 and rebuilds the day's engine records).
2. Or restart: click **Start the day** in the global header; it calls
   `POST /sim/start {"scenario_id":"connected_campus_day"}` and reloads.
3. Or from the API:
   ```bash
   curl -X POST -H "X-Demo-Tenant: sbu_demo" -H "X-Demo-Actor: student_alex" \
     -H "Content-Type: application/json" \
     -d '{"scenario_id":"connected_campus_day"}' \
     http://127.0.0.1:8000/api/v1/sim/start
   ```
4. The day is deterministic: same tenant + same anchor date → same events,
   same work items, same notifications, same projections.

## Pre-flight checklist

- [ ] `cd backend && source .venv/bin/activate && pytest -q` → 498 passed, 3 skipped.
- [ ] `cd frontend && npm run type-check` → 0 errors; `npm run build` → success.
- [ ] Backend and Vite are running; `http://localhost:5173` loads.
- [ ] Tenant **SBU Demo**, persona **Alex (Student)**, click **Start the day**.
- [ ] At 12:20 the signal flow reads 11 / 2 / 8 / 1 and the Event Spine is **resolved**.
- [ ] Facilities as **Morgan** shows the map and two work items; no duplicate map.
- [ ] A full dry run of the 3-minute script (`DEMO_SCRIPT_3MIN.md`) with a timer.
- [ ] A recorded backup of the dry run exists, in case the live demo fails.

## Clean frames vs. the live demo

The header's **Demo elements / Clean view** button toggles every demo-only
element: the simulation bar, `SIMULATION` badges, the demo persona switcher and
chip, the presenter hint, the opening overlay and "Demo data" chips. It is for
still screenshots and clean B-roll only.

- For a customer/clean still: switch it to **Clean view**. Navigation, inbox,
  theme and the tenant switcher keep working.
- For the live demo: switch it back to **Demo elements**. The audience should
  see the SIMULATION bar and the `DEMO PERSONA, NOT AUTHENTICATION` chip.
- The explanatory notes ("acknowledgments are simulated", "synthetic
  deterministic series", "AI provider is mock") stay visible either way.

## What to say — and not to say

Say:
- "simulated", "synthetic", "computed from the simulated day".
- "the server enforces the denial" / "the policy is real".
- "one canonical event, role-appropriate projections".

Do **not** say:
- "live integration", "connected to SOLAR/Brightspace" (all feeds are synthetic).
- "FERPA compliant", "GDPR compliant", "end-to-end encrypted".
- "measured time saved", "production ready".
- "authenticated" — the persona switcher is explicitly labelled
  `DEMO PERSONA, NOT AUTHENTICATION`.

## Known recording risks

- The virtual clock is process-global, not per tenant. When you switch tenants
  mid-recording, click **Start the day** for the new tenant before showing the
  bar, otherwise the header may show real mode.
- The opening overlay plays once per browser session. If you are re-recording,
  it will not play again unless you open a new tab/session (or clear
  `sessionStorage['aurora-opening-seen']`).
- The Demo bar is horizontally scrollable below 640 px; on a phone the persona
  and tenant controls are behind **Demo controls**.
