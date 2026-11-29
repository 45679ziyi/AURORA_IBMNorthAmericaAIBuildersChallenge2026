# Showpiece implementation notes

**Date:** 26 November 2026
**Scope:** the finish pass described in `docs/SHOWPIECE_BRIEF.md` and
`docs/BOB_PROMPTS_SHOWPIECE.md`, applied to the V4 build.

This file records what was built, what was actually run, and what is **not**
done. It is deliberately narrower than the brief: the brief's cut line is met;
several tier-B items are not.

---

## 1. What was delivered (cut line)

| Milestone | Status | What is in the app |
|---|---|---|
| **S0** — story real + reachability | **Done (engine path)** | `POST /sim/start {"scenario_id":"connected_campus_day"}` runs on all four loaded tenants. `app/services/campus/day_runner.py` walks the pack timeline through the real services: canonical events, workflow transitions, entity-graph room updates and `notifications`. Facilities, AcadOps, both instructors, IT and the affected students get engine-produced work items / inbox rows; Dana gets none. Persona / tenant / bell / clock live in a global header at every width (390 → 1440), persisted in `sessionStorage`. |
| **S1** — visual API + primitives | **Done** | `GET /viz/flow`, `/map`, `/spine/{event}`, `/impact/{event}`, `/reach/{event}`, `/day`, `/portability`, `/heatmap`, `/why/{event}`, `/verify/{event}`. Server-computed, role-projected, small-count suppressed. Geometry module with 27 Vitest tests, accessible frame, hidden tables, label map, no-fixture guard. |
| **S2** — signature visuals 1–5 | **Done** | Signal flow (Today), Campus map (Today + Facilities), Event spine (Event Spine), Impact ribbons + Reach rings (Event Spine). Loading / empty / error states; reduced-motion; `<5` privacy. |
| **S3** — more visuals (tier B) | **Done** | Day timeline (6), portability wall (7), KPI sparklines, operations heatmap, why-path graph, AI-verification diff and evaluation bars. |
| **S4** — opening + presenter (tier A) | **Done** | `DayOpening` once per session (skippable, reduced-motion variant); presenter keys `Space → 1–4 P T H C ?`; caption strip off by default. Tier-B responsive/copy pass is partial. |
| **S5** — screenshots + docs | **Done** | `frontend/scripts/visual_shots.py` (82 images: 72 scene/viewport/theme shots + 10 element details) + README strip + updated submission docs + this file + `RECORDING_NOTES.md`. |

---

## 2. Backend

New files:

- `backend/app/services/campus/viz.py` — deterministic day projection. It reads
  the tenant's `TenantConfig.extra_json["viz"]` (building coordinates, walking
  minutes, sections, rooms, the Connected Campus Day timeline) and the current
  virtual clock. No new tables, no business logic duplicated.
- `backend/app/services/campus/day_runner.py` — incremental, idempotent step
  executor. Each handler uses the real services:
  - `CanonicalEvent` + `WorkItem` + `WorkItemTransition` via `workflow_engine.advance`
  - `Notification` rows for the pack's expected audiences
  - `EntityLink` updates (`section → meets_in → room`) and `CalendarEvent` location updates
- `backend/app/api/v1/viz.py` — the six projection routes.
- `backend/tests/test_viz.py` — 6 tests pinning the reference numbers and the
  runner's cross-role behaviour.

Modified:

- `backend/app/services/tenancy/pack_loader.py` — persists the pack's viz
  configuration (buildings, walking minutes, covered routes, sections, rooms,
  scenario, campus events) into `TenantConfig.extra_json`. This is the same
  tenant configuration the engine already uses, not a screen fixture.
- `backend/app/services/campus/scenario.py` — tenant-timezone-aware anchor /
  time helpers; `load_day_scenario(db)` adapter; `resolve_scenario(db, id)`.
- `backend/app/api/v1/sim.py` — resolves the pack day, seeds it in the tenant
  timezone, and runs the day steps on start / advance / reset.
- `backend/app/api/v1/{campus,ops}.py`, `services/campus/{world,ask_personal}.py`
  — call `resolve_scenario` so the planner keeps working when the pack day is
  active.

### Projection rules

`GET /viz/flow` pins the reference counts:

| Tenant / time | processed | decision | handled | filtered |
|---|---|---|---|---|
| sbu_demo 12:20 | 11 | 2 | 8 | 1 |
| rhine_demo 13:35 | 13 | 2 | 9 | 2 |

`GET /viz/spine/incident` always shows the policy denial
(`POLICY_ROOM_REASSIGN_APPROVER`). For `facilities` and `it` actors the person
names are replaced by role labels; students and faculty see names.

`GET /viz/reach/incident` suppresses every count below the tenant
`min_cell_size` (default 5) as the string `"<5"`.

Endpoints accept `?at=HH:MM` for deterministic tests and screenshots; the app
never uses the override.

### Persona counts from the live runner (inbox, work items)

```
sbu_demo 10:10   facilities=(1,1) acadops=(1,2) faculty_jordan=(2,1) faculty_sam=(1,1) alex=(3,0) dana=(0,0) it=(0,1)
sbu_demo 10:40   facilities=(2,2) acadops=(2,3) faculty_jordan=(3,1) faculty_sam=(2,1) alex=(4,0) dana=(0,0) it=(0,1)
sbu_demo 12:20   facilities=(2,3) acadops=(2,4) faculty_jordan=(3,1) faculty_sam=(3,1) alex=(6,0) dana=(0,0) it=(1,2)
rhine_demo 10:40 facilities=(1,2) acadops=(2,3) faculty_jordan=(2,1) faculty_sam=(1,1) alex=(3,0) dana=(0,0) it=(0,1)
rhine_demo 12:20 facilities=(2,3) acadops=(2,4) faculty_jordan=(3,1) faculty_sam=(3,1) alex=(6,0) dana=(0,0) it=(1,2)
rhine_demo 13:35 facilities=(2,3) acadops=(2,4) faculty_jordan=(3,1) faculty_sam=(3,1) alex=(6,0) dana=(0,0) it=(1,2)
```

Every non-zero row is produced by the engine path; no seed script is involved.

---

## 3. Frontend

New (`frontend/src/viz/`): `types.ts`, `vizApi.ts`, `geometry.ts`,
`VizFrame.tsx`, `viz.css`, `SignalFlow.tsx/.css`, `CampusMapViz.tsx/.css`,
`EventSpineViz.tsx/.css`, `ImpactRibbons.tsx/.css`, `ReachRings.tsx/.css`,
`DayTimeline.tsx/.css`, `PortabilityWall.tsx/.css`.

New (`frontend/src/features/trust/`): `EvalBars.tsx/.css`.

New (`frontend/src/components/`): `GlobalHeader`, `DayOpening`,
`PresenterKeys`, `CaptionStrip` (+ CSS) and `frontend/src/hooks/usePresenterMode.ts`,
`frontend/src/lib/demoSession.ts`, `frontend/src/lib/switchTenant.ts`,
`frontend/src/state/demoChrome.tsx` (temporary Demo elements / Clean view switch).

Modified: `App.tsx/.css`, `TodayScreen.tsx`, `FacilitiesScreen.tsx/.css`,
`EventSpinePage.tsx/.css`, `DemoBar.tsx`, `PersonaSwitcher`, `TenantSwitcher`,
`useIdentity`, `lib/time.ts`, `api/client.ts` (structured error messages),
`InboxScreen.tsx` (human why-path labels), `FacultyScreen.tsx` (faculty-scoped
`/viz/faculty` instead of the student calendar).

Every SVG is a `VizFrame`: `role="img"` with a computed aria label, plus a
visually hidden data table with the same numbers. Reduced motion is honoured
per visual. All colour comes from `tokens.css`; a grep for hex literals in
`src/viz` and the new components returns nothing.

Timetable datetimes are now serialized with an explicit UTC offset
(`CalendarEventRead`), so the browser no longer shifts 10:00 AM to 5:00 PM when
SQLite returns a naive timestamp. This fixed the day timeline, the "next"
band and the Career Fair window across every tenant.

The light and dark themes share one token set. Legacy `--color-*` aliases and
missing spacing/radius/font tokens were defined, and the remaining hardcoded
greens/oranges/navies in older screens were replaced, so both themes render the
same components correctly. Axe is 0 serious/critical in both themes.

A temporary **Demo elements / Clean view** switch in the header hides the
demo-only chrome (simulation bar, SIMULATION badges, demo persona switcher and
chip, presenter hint, opening overlay, Demo-data chips) via a `demo-only` class;
it persists in sessionStorage, keeps navigation/tenant switching working, and
leaves the explanatory "simulated" notes visible.

The legacy Facilities map was removed so the page has exactly one map. The
work-queue item is now a real `<button>` inside the `<li>` (no nested
interactive controls), which cleared the remaining serious axe findings.

---

## 4. Commands actually run (results quoted)

```text
cd backend && source .venv/bin/activate && python -m pytest -q
501 passed, 3 skipped, 3 warnings in 25.91s

cd frontend && npm run type-check
tsc --noEmit             # exit 0, 0 errors

cd frontend && npm run build
✓ 2169 modules transformed
dist/assets/index-CAHUSGx1.js   405.47 kB │ gzip: 119.72 kB
✓ built in 1.15s

cd frontend && python3 scripts/visual_shots.py --all-themes
wrote 82 screenshots to docs/screenshots/showpiece
```

Axe (WCAG 2 A/AA, `serious` + `critical`) on `/`, `/facilities`,
`/events/incident` at 1440 and 390 px, dark and light: **0 violations**.

Text sweep over 14 routes × 6 personas: no `NaN`, `undefined`,
`[object Object]`, `svc-`, `record —` or `incident ›`. The only remaining
machine-looking string is the intentional canonical id chip
`ce_hvac_jav-lh1` on the Event Spine, which the brief's own reference shows.

---

## 5. Screenshots reviewed (what was actually seen)

All in `docs/screenshots/showpiece/`.

- `sbu_demo_1220_today_desktop_dark.png` — signal flow with 9 feeds, ring 11,
  buckets 2 / 8 / 1, KPI bars, "SIMULATION"; header shows
  `DEMO PERSONA, NOT AUTHENTICATION`; greeting is "Good afternoon" at 12:20.
- `sbu_demo_1220_facilities_desktop_dark.png` — one full-width campus map
  (padded footprint, walking minutes, Wi-Fi halo, Alex dot, room-move arc),
  Work Queue below; no duplicate legacy map.
- `sbu_demo_1220_spine-facilities_desktop_dark.png` — five lanes, 11 nodes,
  red DENIED card with policy code, resolved chip, impact and reach below.
- `sbu_demo_1220_spine-student_desktop_dark.png` — same event, person names
  visible (student projection).
- `rhine_demo_1335_today_desktop_dark.png` — 24-hour clock 13:35, counts
  13 / 2 / 9 / 2, Rhine vocabulary.
- `sbu_demo_1220_today_mobile_dark.png` / `..._facilities_mobile_dark.png` —
  compact header ("Demo controls"), compact map list on mobile; no horizontal
  page overflow.
- `sbu_demo_1220_day-timeline_desktop_dark.png` — classes at 10:00 / 12:30 /
  15:00, two automatic study blocks, the Career Fair 2–5 PM, the hatched
  conflict over CSE 316 and the fair, the "Attend 14:00–14:45 · leave by 14:49"
  window, and the 23:59 deadline chip.
- `sbu_demo_1220_portability_desktop_dark.png` — four cards at the same instant:
  SBU 12:20 PM, Northbridge 11:20 AM, Pacific 9:20 AM, Rhine 18:20 (24-hour),
  each with term/credit/week metadata and its own campus dot pattern.
- `sbu_demo_1220_heatmap_desktop_dark.png` — 9 buildings × 13 hours,
  pale-to-teal temperature ramp, Javits 10:00 outlined with a `!`, "Cooling
  fault" legend, now marker on 12:00.
- `sbu_demo_1220_verification_desktop_dark.png` — model sentence with 27.8, 2,
  168, 120 in green and only `201` in red; five VERIFIED fact rows, one
  REJECTED room with its reason, mock-provider fallback.
- `sbu_demo_1220_trust_desktop_dark.png` — evaluation bars, verification diff,
  suite table and the four-university wall on one screen.
- Light-theme variants of Today, Facilities, Event Spine and Trust.

---

## 6. Known gaps (honest list)

All seven signature visuals, the tier-B extras and the quality gates are now
built. What remains is product-level, not showpiece-level:

1. **The AI is the mock provider.** The verification diff is real in shape
   (model text, fact set, verifier result) but the text is deterministic; the
   watsonx path is code-reviewed, not executed. No API key is configured.
2. **Retrieval eval is “not run”** because the eval report has no retrieval
   cases in this environment; the bar chart shows that honestly.
3. **No real screen-reader pass.** Accessibility is verified with axe at
   1440/390 and dark/light (0 serious/critical) and hidden data tables, not
   with VoiceOver/NVDA.
4. **Real canonical ids on the Event Spine** now classify by event type
   (incident / service_disruption / event_change) and render a matching
   spine, but a canonical id for a workflow without a scenario spine (e.g.
   course_update) still falls back to the incident view.
5. **`/sim` writes both a per-tenant clock and the legacy global clock.**
   Requests are tenant-scoped via a contextvar, and `/viz` prefers the tenant
   `SimState`; a process still hosts one simulation at a time in the sense that
   the demo advances one tenant clock per request, but switching tenants now
   carries the story time correctly.
6. **Frontend unit tests cover pure geometry, the label map and the
   no-fixture guard** (27 tests). They do not render React components; visual
   correctness is covered by the 82 screenshots and the axe gate.
7. **No ESLint run.** ESLint is not installed in this environment; TypeScript
   strict, Vitest and axe are the gates that actually ran.
