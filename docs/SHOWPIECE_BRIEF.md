# AURORA Showpiece Brief: from "it works" to "it wows"

**Date:** November 13, 2026
**Applies to:** the latest uploaded build (the one with tenancy, authorization, work items, inbox, evals and submission docs)
**Companion files:** `aurora_visual_reference.html` (an interactive, working visual prototype built from the four validated tenant packs), `BOB_PROMPTS_SHOWPIECE.md` (prompts S0 to S5), and two preview screenshots.
**Read order:** this file, then open the reference HTML and scrub the day, then the prompts. The earlier briefs (`V3_PLATFORM_BRIEF.md`, `V2_BRIEF.md`) stay in force; this one changes what gets built next and in what order.

---

# 0. Short answers

**Is it flat because there are no charts?** Partly. The build has almost no data visualization, and the two screens that should carry the whole story (the Event Spine and the Facilities map) are plain text and a few faint circles. But charts alone would not fix it. I ran the app, played the day, and clicked through every role. Three things matter more than charts, in this order:

1. **The connected story is not actually alive.** The signature scenario cannot be started from the app, and when the only runnable scenario plays, no role other than the student ever receives anything. The multi-role content you see is inserted by a seed script, row by row. (Section 1.)
2. **The multi-role and multi-university controls cannot be reached on a laptop.** The persona and tenant switchers exist only in the mobile top bar. A judge on a desktop never sees a faculty, facilities or second-university view. (Section 1.)
3. **The intelligence is invisible.** Nothing on screen shows signals being fused, a decision being made, or an event reaching people. Only after those three do charts become the multiplier.

**Is it first-place quality?** Not yet, and the gap is mostly in what a viewer experiences in the first thirty seconds, not in how many features exist. The engineering underneath is strong (481 backend tests pass, build and type-check are clean, authorization and isolation exist). The presentation hides it, and in two places the demo does not run the way the documentation says it does.

**What I built to show the difference:** `aurora_visual_reference.html`, a single file you can open. It draws seven signature visuals from the real packs, driven by a time scrubber and a tenant switch. It is a **visual specification**, not production code. Section 4 explains how to port it.

---

# 1. What I measured on the latest build

All of this was run, not read from the logs.

| Check | Result |
|---|---|
| Backend tests | **481 passed, 3 skipped** |
| `tsc --noEmit` and `vite build` | clean; 323 kB JS |
| Four tenant packs load through Bob's CLI | yes |
| `POST /sim/start {scenario_id: "connected_campus_day"}` | **500 Internal Server Error.** The `/sim` runner loads `sample-data/scenarios/<id>.json`; the pack's Connected Campus Day is not wired in. Only the older `disrupted_tuesday` starts. |
| Playing `disrupted_tuesday` with director mode on, then asking every persona (student, faculty, facilities, academic operations, IT) for work items and inbox at 07:30, 10:10, 10:40 and 12:20 | **0 work items and 0 inbox messages for every persona at every checkpoint.** The cross-role machinery exists and is tested in isolation, but the live day never drives it. |
| `scripts/seed_video_demo.py` | Inserts Moves, Notifications, Work Items and Canonical Events **directly into the tables** so "every screen has meaningful content" for recording. After running it, facilities shows 3 work items and the student 2 inbox items. These are pre-built rows, not engine output. |
| Portability tests | They run `disrupted_tuesday` for every tenant, so they prove packs load and formats differ, not that the connected day replays per tenant. |
| Persona switcher, tenant switcher | Rendered only in the `<640 px` top bar. Playwright at 1440 px reports the persona button "not visible". On desktop the only way to change role is to resize the window. |
| Event Spine at 1440 px (facilities persona) | A text document: header chips, "Facts" rows with raw identifiers (`it_monitor`, "Signal from it_monitor, record —"), `svc-wifi`, "incident › wifi_degraded", a flat bar labeled "It, fewer than 5". No timeline, no lanes, no graphic of any kind. |
| Facilities workspace | A small map of five faint circles whose labels spill outside the frame, no incident marked on it, no legend. The work item card says **"Affected sections: NaN"**. |
| Student Today at 12:20 | Two columns now, but "Ops alert: JAV-101 incident, 1 class(es), 78 students" is still open and proposed (it was meant to resolve at 10:35), next to a second card describing the same fault. The timeline still draws signal markers as small boxes overlapping the blocks. |
| Charts anywhere | One sparkline in Campus Operations. Nothing else. |

**Honesty point for the submission.** A seed script that pre-writes the rows a demo shows is acceptable as a recording convenience only if the demo is described as simulated and the real engine can also produce the same state. Today it cannot (the signature scenario does not run), so a viewer would be shown outcomes the system did not compute. Fix the engine path first (S0). Keep the seed only as an optional, clearly labeled shortcut.

---

# 2. Why it feels flat (ranked)

| Rank | Cause | Effect on a viewer |
|---|---|---|
| 1 | The live story is not wired (Section 1, rows 3 to 5) | Clicking around shows static content. Nothing happens when time passes, which is the whole point of the product. |
| 2 | Role and tenant controls hidden on desktop | The platform claim ("many roles, many universities") never appears. |
| 3 | The intelligence is not visible: no flow of signals, no decision moment, no reach | The product looks like a to-do list with a calendar. |
| 4 | The signature screens are text and tiny graphics | No memorable image. Nothing to screenshot. |
| 5 | Leftover defects: unresolved ops alert, duplicate cards, `NaN`, raw identifiers | Looks unfinished. A single `NaN` costs more credibility than a missing feature. |
| 6 | No narrative frame: no "day begins" moment, no before and after, no presenter mode | Even a good screen needs a story to land. |
| 7 | The strongest evidence is buried (tests, evals, isolation, four universities) | Judges cannot credit what they cannot see in two minutes. |

---

# 3. What "wow" means here

A top-tier entry does not have more screens. It has **one image that explains the product in three seconds**, **one moment where the system does something a viewer did not expect**, and **proof that it is not staged.**

Principles for everything that follows:

1. **Make the invisible visible.** The product's value is fusion and routing. Draw signals flowing in, decisions coming out, an event reaching people.
2. **One hero visual per screen.** Everything else supports it.
3. **Motion that explains**, never decorates: a signal travels to the core and out to a bucket; an incident ripples; a route updates. Every animation has a reduced-motion equivalent.
4. **Every number is drawn.** A count becomes a bar, a ring or a ribbon width.
5. **The 10-second rule.** On first load, with no clicks, the viewer should see the flow, the map and a decision.
6. **The story must be real.** The engine produces what the screens show, and the screens say "simulation".
7. **Privacy stays visible in the visuals.** Facilities and IT see counts and "<5", never names. The visuals are computed from authorized projections, never from raw records.

---

# 4. The reference prototype

Open `aurora_visual_reference.html` in a browser. Drag the time slider across the day, press **Play day**, or switch the university at the top.

| # | Visual | What it proves | Driven by |
|---|---|---|---|
| 1 | **Signal flow** | Seven feeds in; a few decisions out; most signals handled or filtered. Particles travel feed to core to bucket; counters update. | the day's signals, classified handled / decision / filtered by the engine |
| 2 | **Campus map** | The campus is connected: building coordinates and walking minutes from the pack, a campus footprint, incident ripples, Wi-Fi zone, rain, the student's route, sections in session, a room-move arrow, a resolved check. | pack coordinates and state at time *t* |
| 3 | **Event spine** | One canonical event across five role lanes, curved cause-and-effect edges, a **denied** action, resolution reaching everyone, status chip and event ID. | work items, decisions and notifications of one event |
| 4 | **Impact ribbons** | Incident to sections to outcomes, ribbon width equals headcount (168 students), the later section turns green when the room move is approved. | impact graph |
| 5 | **Reach rings** | Per role, notified and acknowledged; "<5" small-count suppression visible. | notification table and the privacy rule |
| 6 | **A student's day** | Classes, automatic study blocks, a moved Career Fair, a hatched conflict, and the one workable window (or "after class" when none exists). | planner and detectors |
| 7 | **Portability wall** | Four universities side by side: different time zone, week, term system, clock and names, each with its own campus shape. Pick one to drive everything above. | tenant packs |

What the prototype already demonstrates beyond the pictures:

- It runs on **all four packs** with no code branch: Pacific Time and a quarter system, Berlin time with a **24-hour clock** and ECTS, different building layouts, different team names (for example "Examinations and Timetabling").
- It recomputes everything from data at any time. No frames are pre-rendered.
- The Career Fair logic adapts per tenant (a window before class where one exists, otherwise after class).

**What it is not:** it is not production code and it uses a simplified model (for example the acknowledgment rates and the two filtered signals are illustrative, and the student's route is a straight-line approximation). Bob ports the **geometry and layout rules** into React components fed by the real API, with the same visual language. He does not embed this file and he does not feed the real components from fixtures.

## 4.1 Porting plan

| Reference function | Component (new) | Data source | Notes |
|---|---|---|---|
| `drawFlow` | `SignalFlow` | `GET /viz/flow` | Particle position is a pure function of event age; unit test it |
| `drawMap` | `CampusMap` (replace the current one) | `GET /viz/map` | Footprint is the convex hull of buildings padded by a large rounded stroke; on mobile collapse to a building list with status chips |
| `drawSpine` | `EventSpine` (replace the text page body) | `GET /viz/spine/{event}` | Lane layout with per-lane collision avoidance (`W(n)`, minimum 14 px gap) |
| `drawSankey` | `ImpactRibbons` | `GET /viz/impact/{event}` | Ribbon height = headcount × scale; counts below the tenant threshold render as "<5" |
| `drawReach` | `ReachRings` | `GET /events/{id}/reach` | Existing endpoint; add acknowledged fraction |
| `drawGantt` + `alexPlan` | `DayTimeline` | existing planner and moves | Keep the planner's real windows; this is only the drawing |
| `drawWall` | `PortabilityWall` | `GET /tenants` plus pack summary | Used on the Admin and Trust screens and in the pitch |

---

# 5. Data contracts for the visuals (authorization-aware)

All visual endpoints are **projections computed on the server** for the current actor and tenant. The browser never receives names or counts the actor may not see. Tests assert this.

```json
GET /viz/flow
{ "now": "...", "feeds": ["SOLAR","Brightspace","Events","Library","Shuttle","Weather","Building Ops","IT Status","People"],
  "signals": [{"id":"sig-007","feed":"Building Ops","at":"...","label":"Cooling fault","outcome":"decision|handled|filtered","reason":"..."}],
  "counts": {"processed": 11, "decision": 2, "handled": 8, "filtered": 1} }

GET /viz/map
{ "tenant": "sbu_demo", "buildings": [{"id":"JAV","name":"...","kind":"academic","x":5,"y":4,"status":"incident|wifi|ok","sessions":[{"label":"CSE 214","count":78}]}],
  "walk": {"LE-CS": 4}, "covered": ["MEL-SAC"], "wifi_zone": ["JAV","MEL"], "rain": {"from":"14:00","to":"17:00"},
  "route": {"legs":[["MEL","JAV"]], "position": {"x":5.1,"y":4.2}, "leave_by": "09:51"} }

GET /viz/spine/{canonical_event_id}
{ "status": "in_progress", "lanes": ["Source","Facilities","Academic Operations","Faculty","Students"],
  "nodes": [{"id":"n7","lane":2,"at":"...","label":"Approved, with rationale","sub":"Taylor","kind":"decision","actor_mode":"autopilot"}],
  "edges": [["n5","n7"]], "denied": [{"node":"n6","reason_code":"POLICY_ROOM_REASSIGN_APPROVER"}] }

GET /viz/impact/{canonical_event_id}
{ "incident": {...}, "sections": [{"code":"CSE 214","headcount":78,"state":"in_session"}], "outcomes": [{"label":"Moved: CS LH2","headcount":90,"state":"applied"}] }
```

The `/viz/*` routes reuse the existing graph, workflow, notification and privacy code. No new business logic.

---

# 6. More visuals worth building (after the seven)

| Visual | Where | Why it adds value |
|---|---|---|
| **Operations center**: building × hour heatmap of occupancy or temperature (synthetic, deterministic) with anomaly cells outlined | Facilities and Campus Operations | The "AI brain with sensors" idea from your original concept, finally on screen |
| **KPI strip** with real sparklines (signals processed, decisions asked, handled automatically, filtered) | Top of Today and Admin | Gives numbers a shape; computed from the day, labeled "from this simulated day" |
| **Why am I seeing this**: a tiny node-link path "You → enrolled in → CSE 214 → meets in → JAV LH1 → incident" | Every decision card's Why drawer | Explainability as a picture instead of a paragraph |
| **AI verification diff**: model text on the left, the fact set on the right, each number highlighted green when verified, red when rejected | Trust and Quality and the AI badge | Shows that the AI is guarded, which is the IBM story |
| **Evaluation charts**: horizontal bars with threshold lines for each suite (extraction, retrieval, injection, authorization, leakage, determinism) | Trust and Quality | Turns the test suite into proof you can see |
| **Before and after**: five separate systems and a student in the middle, animating into one layer | First screen of the pitch, and an optional first-run overlay | The one-second "why does this exist" |

---

# 7. Experience: the first thirty seconds

## 7.1 Reachability (S0, blocking)

- Move the **tenant switcher, persona switcher and Inbox bell into a global header that is visible at every width.** On phones it may collapse into a single "Demo controls" button, but it must exist. Keep the label `DEMO PERSONA, NOT AUTHENTICATION` next to the persona control.
- Persist the chosen tenant and persona across page reloads (session storage) so a presenter is not reset by a refresh. Persona and tenant stay demo-only and are still enforced on the server.
- The Demo bar must not overlap the rail; the rail starts below it.

## 7.2 A "Day begins" opening

A first-run overlay (skippable, never shown again in the session) plays the **Before and after** explainer in about six seconds: five system tiles (SOLAR, Brightspace, events, library, facilities) with a student in the middle, then the tiles flow into the AURORA ring and out as three outcomes. Then the command center appears with the Signal flow and the Campus map visible without scrolling.

## 7.3 Presenter mode

A keyboard-driven mode for recording: `Space` play or pause, `→` next signal, `1`–`4` jump to key moments (incident, approval, Wi-Fi, conflict), `P` cycle persona, `T` cycle tenant, `H` hide the control bar for clean capture. A caption strip (off by default) names each moment in one line ("A room change in SOLAR. AURORA updates your calendar and tells you when to leave."). Presenter mode never changes data; it only drives the same endpoints.

## 7.4 Copy and labels

No raw identifiers in the UI. Replace machine strings with human ones through one label map (Appendix C). Times and names come from the tenant config. Every simulated item says "Simulation" or "Synthetic". Empty, loading, error, stale and permission-denied states use the same voice as the rest of the product.

## 7.5 Motion

One choreography, three beats: **arrive** (a signal travels to the core), **decide** (the core pulses, a card settles into place), **resolve** (a check appears, a ribbon turns green). Everything else is still. Respect `prefers-reduced-motion` by replacing movement with an instant state change plus a short highlight. No looping decoration other than the slow core ring, which also stops under reduced motion.

## 7.6 Responsive behavior

| Visual | Desktop | Tablet | Phone |
|---|---|---|---|
| Signal flow | full | full | vertical: feeds above, three buckets below |
| Campus map | full | full | a building list with status chips and a small map thumbnail |
| Event spine | five lanes | five lanes | lanes become a vertical timeline, grouped by time |
| Impact ribbons, reach rings | side by side | stacked | stacked |
| Day timeline | full | full | horizontal scroll inside a focusable, named region |

---

# 8. S0: make the story real (prerequisites, before any new visual)

These are the defects that make the demo untrue. Fix and test them first.

1. **Wire the pack's Connected Campus Day into the runner.** `POST /sim/start` must accept the pack scenario (`connected_campus_day`) for any loaded tenant, executing the pack's timeline through the real workflows (course update, room reassignment with two-step approval, Wi-Fi disruption with correlation, event change). No seed script involved. Replace the V2 scenario in the portability tests with this one so the golden day genuinely replays on all four tenants.
2. **Every persona receives what the story says.** After the cooling fault, facilities, both instructors, academic operations and the right students have work items or notifications **produced by the engine**, and non-affected personas have none. Add the test from the V3 brief (Section 7.2) against the live runner, not the seed.
3. **Resolve the ops alert.** When the room move is applied, the ops move resolves and keeps its counts from the moment of the decision (2 sections, 168 students). Remove the duplicate "HVAC fault" card.
4. **Remove the legacy cards** that still appear in scenario mode (legacy tasks generating moves), or isolate them (the U0 items in the V3 prompts).
5. **Fix `NaN` and every raw identifier** found by a UI text sweep (grep the rendered DOM in tests for `NaN`, `undefined`, `[object Object]`, `svc-`, `ce-`).
6. **Keep `seed_video_demo.py` only as an optional shortcut**, prefixed in its output with a warning that it pre-writes rows, and exclude it from the README's main path.

---

# 9. Quality gates for the visual work

| Gate | How |
|---|---|
| **Visual regression** | A script renders Student, Facilities and the Event Spine at 07:30, 10:10, 12:20 and 16:15, on two tenants (at least `sbu_demo` and `rhine_demo`), at 1440 and 390 px, light and dark. A human (or you with me) reviews them against the reference. |
| **Geometry is testable** | The layout functions (particle position, lane collision, ribbon heights, map projection, convex hull, route interpolation) are pure TypeScript functions with unit tests: given inputs, exact outputs; no overlap in a lane; ribbon heights sum to the total; hull contains every point. |
| **Accessibility of graphics** | Each SVG has `role="img"` with a computed `aria-label` summary and a visually hidden data table equivalent; interactive nodes are focusable with names; color is never the only signal (shape, label or pattern too); axe zero serious or critical. |
| **Performance** | Scrubbing the day redraws in under 16 ms per frame on a mid laptop for the map and flow. If not, memoize geometry and only update changed nodes. |
| **Truthfulness** | Every visual reads from the API (`/viz/*`). Grep test: no visual component imports a fixture or a pack file. A visible `Simulation` label remains on all of them. |
| **Privacy** | A test fetches each `/viz/*` route as each persona and asserts no name appears where the policy allows counts only, and counts under the threshold are `"<5"`. |

---

# 10. Milestones and the cut line

| Milestone | Scope | Tier |
|---|---|---|
| **S0** | Section 7.1 reachability and Section 8 (make the story real) | **A** |
| **S1** | `/viz/*` endpoints with authorized projections; chart primitives (scales, axes, SVG helpers, label map); geometry unit tests | **A** |
| **S2** | Signature visuals 1 to 5 in the real app: Signal flow, Campus map, Event spine, Impact ribbons, Reach rings, wired into Student, Facilities and the Event Spine page | **A** |
| **S3** | Day timeline, Portability wall, KPI strip, Operations heatmap, Trust charts, Why path graph, AI verification diff | **B** |
| **S4** | "Day begins" opening, Presenter mode, motion choreography, copy pass, responsive variants, empty and error states | **A** for opening and presenter mode; **B** for the rest |
| **S5** | Screenshots from the real app, README strip, 3-minute storyboard and slides refresh, re-record notes | **A** |

**Cut line.** If time runs short, the minimum that still looks first-rate is S0, S1, the Signal flow, Campus map and Event spine from S2, the "Day begins" opening and Presenter mode from S4, and S5. Do not start S3 before those pass their gates.

---

# 11. Three-minute storyboard (with the new visuals)

1. **0:00 to 0:15. Before and after.** Five systems, one student in the middle, the tiles flowing into one ring. One sentence: "A university is five systems. The student is the integrator."
2. **0:15 to 0:50. The day plays.** Press Play at the fast speed. Signals travel in the Signal flow. Counters climb. Point at "1 filtered": "The shuttle delay does not affect this student, so it stayed quiet."
3. **0:50 to 1:35. One event, five roles.** The incident ripples on the map. Open the Event Spine. Facilities proposes the room move, tries to approve it, and is **denied**. Switch to academic operations and approve. The ribbon for the later class turns green; the reach rings fill.
4. **1:35 to 2:05. A real decision for a student.** The Career Fair collides with a class. Show the hatched conflict and the single workable window. Approve with one tap.
5. **2:05 to 2:35. Four universities.** The Portability wall. Switch to Rhine: 24-hour clock, Berlin time, different names, same day replayed by the same engine.
6. **2:35 to 2:55. Proof.** Trust and Quality: the evaluation bars against their threshold lines, the AI verification diff.
7. **2:55 to 3:00. Close.** "Read-only, advisory, synthetic. A coordination layer for any university. Built with IBM Bob."

Say "simulated" out loud where it applies. Do not say "live integration", "FERPA compliant", "end-to-end encrypted" or "measured time saved".

---

# 12. Risks

| Risk | Mitigation |
|---|---|
| Visuals drawn from fixtures instead of the engine look right but are not true | Gates in Section 9 (API-only data, grep test, `Simulation` label) |
| Over-investing in polish before the story is real | S0 is tier A and blocks S2 |
| Heavy chart libraries slow the app and add risk | Hand-built SVG with small pure functions; at most `d3-scale` and `d3-shape` if needed |
| Animation hurts accessibility | Reduced-motion equivalents; no information carried by motion alone |
| The demo breaks live | Replay from reset is deterministic; the engine path is the default; a recorded video is the backup |
| Mobile suffers | Section 7.6 variants and the screenshot gate at 390 px |

---

# Appendix A: Color semantics (keep the First Light tokens)

| Meaning | Token | Use |
|---|---|---|
| Handled, now, primary action | `--dawn` | handled bucket, class in session, "now" marker |
| Needs a decision, the student's own path | `--violet` | decision bucket, the student, AURORA-suggested items |
| Work in progress, warning, Wi-Fi zone | `--amber` | work items, degraded service |
| Incident, denied, conflict | `--red` | incident ripple, denied step, conflict hatch |
| Resolved | green | check marks, resolved ribbon |
| Filtered, inactive | muted ink | filtered bucket, future steps |

Charts never rely on color alone: add a shape, label or pattern (for example the hatched conflict).

# Appendix B: Rules the reference uses (copy them, then test them)

- Walking buffer 3 minutes; start rounded up and end rounded down to 5 minutes; windows of at least 30 minutes.
- Signal particle: first 12 virtual minutes along the feed path, next 14 along the output path, then settled and counted.
- Map footprint: convex hull of the buildings, drawn with a 120 px rounded stroke at low opacity. Walking edges shown only up to 9 minutes; labels up to 6.
- Spine lanes: per-lane minimum gap 14 px between nodes (`W(n) = max(150, label length × 7.3)`); edges are curves between lanes and straight lines inside one lane.
- Ribbon height proportional to headcount; right-hand outcome turns green on approval.
- Career Fair: attend before class if the window is at least 30 minutes, otherwise after class, otherwise skip.
- Reach rings: in production the acknowledged fraction comes from the notification table, not a ramp.

# Appendix C: Label map (no raw identifiers in the UI)

| Raw | Show |
|---|---|
| `incident › wifi_degraded` | "Wi-Fi degraded in the library area" |
| `svc-wifi` | "Campus Wi-Fi" |
| `it_monitor`, `it_casey (human)` | "IT monitoring", "Casey, IT (by hand)" |
| `record —` | omit the empty field |
| `actor_mode: autopilot` | "Automatic (demo actor)" |
| `triage`, `impact_assessed` | "Being assessed", "Impact known" |
| `fewer than 5` bar | "<5 people" with a hollow ring |

Role and team names always come from the tenant's `role_vocabulary`.
