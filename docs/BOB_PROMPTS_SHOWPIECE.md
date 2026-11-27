# AURORA Showpiece: Prompts for IBM Bob

Six prompts, S0 to S5. Paste them **in order**, one per Bob session. They assume `docs/SHOWPIECE_BRIEF.md` and `aurora_visual_reference.html` are in the project.

## How to use

1. Put these files in the project: `docs/SHOWPIECE_BRIEF.md`, `docs/BOB_PROMPTS_SHOWPIECE.md`, `aurora_visual_reference.html` (anywhere Bob can open it, for example `docs/reference/`).
2. Paste **S0** first. It is blocking: until the connected day runs through the real engine and the role switchers are reachable on a laptop, nothing new should be built on top. Send the project back and I will re-run the checks myself before you continue.
3. S1 and S2 are the heart of the change. After S2 the app has its signature images. S3 to S5 are polish and packaging.
4. If Bob stops partway, paste: `Continue milestone Sx from docs/BOB_PROMPTS_SHOWPIECE.md. Re-run the previous gate first, then finish the remaining items.`
5. **Cut line:** if time is short, stop after S0, S1, the Signal flow, Campus map and Event spine from S2, the opening and presenter mode from S4, and S5.

---

## S0: Make the story real and reachable (blocking)

```text
Read docs/SHOWPIECE_BRIEF.md Sections 1, 7.1, 8 and 9. Implement milestone S0. Add no new visuals.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S0 ITEMS
1. Wire the pack scenario into the runner. POST /sim/start must accept scenario_id "connected_campus_day" for any loaded tenant and execute that tenant's pack timeline through the REAL workflows (course update, room reassignment with facilities proposing and academic operations approving, Wi-Fi disruption with the student report correlated into the same event, event change). Today it returns 500. No seed script may be involved. Keep disrupted_tuesday working.
2. Every persona gets what the story says, produced by the engine. After the cooling fault, facilities, both instructors, academic operations and the right students have work items or notifications; non-affected personas (for example student_dana) have none. Reproduce this against the live runner for sbu_demo and for rhine_demo.
3. Replace the V2 scenario in the portability tests with connected_campus_day, so the golden day genuinely replays on all four tenants with identical assertions and an identical state hash on replay. Keep one test for disrupted_tuesday.
4. Resolve the ops alert. When the room move is applied the ops move resolves and freezes its counts at the decision (2 sections, 168 students). Remove the duplicate "HVAC fault" card. Remove or isolate legacy tasks that still generate moves in scenario mode.
5. Reachability. Move the tenant switcher, persona switcher (with the "DEMO PERSONA, NOT AUTHENTICATION" chip) and the Inbox bell into a global header visible at every width (on phones it may collapse into one "Demo controls" button). Persist tenant and persona in session storage across reloads. The rail starts below the Demo bar.
6. Text sweep. Fix "Affected sections: NaN" and every raw identifier in the UI (svc-, ce-, "record —", "incident › wifi_degraded"). Add a test that renders each screen for each persona and asserts the DOM contains no "NaN", "undefined", "[object Object]", "svc-" or "ce-".
7. Keep scripts/seed_video_demo.py only as an optional shortcut: print a warning that it pre-writes rows, and remove it from the README's main path.

GATE
- pytest: all pass (report count; the baseline is 481 passed, 3 skipped). Type-check and build pass.
- Quote the output of this check for sbu_demo AND rhine_demo: start connected_campus_day with director mode on, advance to 10:10, 10:40 and 12:20, and for each persona print the number of work items and inbox messages. The numbers must match the story (facilities, instructors, academic operations, the affected students non-zero; Dana zero).
- ui_check at 1440 px with a Playwright assertion that the persona and tenant switchers are visible; 0 overflow, 0 serious or critical axe.

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```

## S1: Visual API and primitives

```text
Read docs/SHOWPIECE_BRIEF.md Sections 4.1, 5, 9 and Appendices A to C. Implement milestone S1: the data and the building blocks, with no screens yet.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S1 ITEMS
1. Endpoints, computed on the server for the current actor and tenant, reusing the existing graph, workflow, notification and privacy code (no new business logic): GET /viz/flow, GET /viz/map, GET /viz/spine/{canonical_event_id}, GET /viz/impact/{canonical_event_id}. Shapes as in Section 5. Add the acknowledged fraction to GET /events/{id}/reach. Authorization and small-count suppression apply: roles with counts-only purpose never receive names, and counts below the tenant threshold are returned as "<5" (a string flag, not a number).
2. Signal classification: every signal in /viz/flow carries outcome (decision, handled, filtered) and a reason, computed by the engine from relevance rules, never from a fixture flag.
3. Frontend primitives in src/viz/: a pure TypeScript geometry module (linear and time scales, bezier path builders, convex hull, rounded padded hull path, lane layout with per-lane collision avoidance, ribbon heights, route interpolation along legs, particle position from event age) with unit tests; an SVG helper layer; an accessible chart wrapper that renders role="img", a computed aria-label summary and a visually hidden data table; and the label map from Appendix C.
4. Unit tests (Vitest or the existing test runner; add it only if there is none): lane layout never overlaps nodes by less than the minimum gap; ribbon heights sum to the total; the hull contains every point; route interpolation is continuous at leg boundaries; particle position is 0 at age 0 and settles after the full duration; label map covers every raw identifier listed in Appendix C.
5. Backend tests: each /viz route as each persona (a counts-only persona never sees a name; "<5" appears for small counts; an unauthorized persona gets 403 or an explained empty view; another tenant's event id returns 404).

GATE
- pytest and the frontend unit tests all pass (report counts). Type-check and build pass.
- Quote the real JSON of /viz/spine for the cooling fault as facilities_morgan and as student_alex (same canonical event, different projections).

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```

## S2: Signature visuals 1 to 5 in the real app

```text
Read docs/SHOWPIECE_BRIEF.md Sections 3, 4, 4.1, 7.5 and 7.6. Open aurora_visual_reference.html and study visuals 1 to 5. Implement milestone S2: SignalFlow, CampusMap, EventSpine, ImpactRibbons and ReachRings as React components fed by /viz/*, with the same visual language as the reference.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S2 ITEMS
1. SignalFlow: feeds on the left, the AURORA ring in the center (slow rotation, stopped under reduced motion), three buckets on the right (Needs your decision, Handled for you, Filtered as not relevant) with counts and the latest item. Signals travel as glowing particles using the geometry from S1. Put it at the top of Today so it is visible without scrolling at 1440 px.
2. CampusMap: replace the current map. Campus footprint (padded hull), walking edges with minutes, covered walkways dashed, building nodes by kind, sections-in-session pills, incident ripples (static ring under reduced motion), Wi-Fi zone, rain overlay, the student's route and position, a room-move arrow, a resolved check. Click a building for its rooms and status. Use it on Today (student route), Facilities and IT. On phones, render a building list with status chips and a small thumbnail.
3. EventSpine: replace the body of the Event Spine page with the swimlane (Source and the role lanes, curved edges, per-lane collision avoidance, a clearly drawn DENIED node with the policy reason, status chip, short event id). Keep the existing facts, discussion, audit and what-if sections below it, restyled. On phones render a vertical timeline grouped by time.
4. ImpactRibbons and ReachRings beside the spine and on Facilities: ribbon widths equal headcount; the later section turns green when the room move is applied; counts below the threshold render as "<5" with a hollow ring.
5. Every component has: loading skeleton, empty, error, stale and permission-denied states; an accessible summary and hidden table; keyboard-focusable nodes with names.
6. Scrubbing and playing the Demo bar updates all visuals through the API; nothing animates from a local timer that disagrees with the virtual clock.
7. Add a screenshot script (frontend/scripts/visual_shots.py) that starts connected_campus_day on sbu_demo and rhine_demo, advances to 07:30, 10:10, 12:20 and 16:15 and captures Today, Facilities (as facilities_morgan) and the Event Spine (as facilities_morgan and as student_alex) at 1440 and 390 px, light and dark, into docs/screenshots/s2/.

GATE
- Type-check and build pass. All unit and backend tests pass. ui_check (scenario started, 12:20) shows 0 overflow and 0 serious or critical axe, including the new SVGs.
- A grep test proves no component under src/viz imports a fixture, a pack file or sample-data.
- Run the screenshot script. VIEW the 12:20 images of Today and the Event Spine on both tenants and describe what you actually see next to what the reference shows. List differences. If you cannot view images, say so and do not describe them.

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```

## S3: More visuals and proof charts (tier B)

```text
Read docs/SHOWPIECE_BRIEF.md Section 6 and visuals 6 and 7 of the reference. Implement milestone S3 only after S0 to S2 pass their gates.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S3 ITEMS
1. DayTimeline: redraw the student's day (classes, automatic blocks, events, deadline, conflict hatch, the single workable window or "after class" fallback, now marker) from the real planner and moves. Replace the current timeline on Today.
2. PortabilityWall: four universities side by side with local time in each tenant's format, time zone, term system, credit unit and a mini campus shape; selecting one switches the tenant. Show it on Admin and Trust and Quality.
3. KPI strip with real sparklines of the day (signals processed, decisions asked, handled automatically, filtered), labeled "from this simulated day".
4. Operations heatmap (building by hour, occupancy or temperature, deterministic synthetic series from the simulator) with anomaly cells outlined, on Facilities and Campus Operations. Add GET /viz/heatmap computed from the existing simulator.
5. Why path: a small node-link graph for each decision's Why drawer ("You, enrolled in, CSE 214, meets in, JAV LH1, incident"), built from the same entity_links the engine used.
6. AI verification diff on Trust and Quality: the model text beside the fact set, each verified number highlighted, each rejected value marked, with the fallback used shown.
7. Evaluation charts: horizontal bars for each eval suite with its threshold line, from data/eval_report.json. Show "not run" when a suite has no result.

GATE
- All tests pass; type-check and build; ui_check 0 overflow and 0 serious or critical. Re-run the screenshot script and view the new visuals; describe what you saw.

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```

## S4: Opening, presenter mode, motion, copy and responsive polish

```text
Read docs/SHOWPIECE_BRIEF.md Sections 7.2 to 7.6 and 11. Implement milestone S4. Tier A: the opening and presenter mode. Tier B: the rest.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S4 ITEMS
1. "Day begins" opening: a skippable, once-per-session overlay of about six seconds. Five system tiles (SOLAR, Brightspace, events, library, facilities) and a student in the middle flow into the AURORA ring and out as three outcomes, then the command center appears with the Signal flow and the Campus map visible without scrolling. Reduced motion: show the final state with a short highlight.
2. Presenter mode: Space play or pause, Right arrow next signal, keys 1 to 4 jump to key moments (incident, approval, Wi-Fi, conflict), P cycle persona, T cycle tenant, H hide the control bar. An optional one-line caption strip naming each moment. It only drives existing endpoints and never changes data. Document the keys in the README.
3. Motion choreography with three beats only (arrive, decide, resolve) and reduced-motion equivalents for each. Remove any other decorative motion.
4. Copy pass: apply the label map everywhere; confirm tenant vocabulary and formats on every screen; consistent voice in empty, loading, error, stale and permission-denied states.
5. Responsive variants exactly as Section 7.6, checked at 390, 768 and 1440 px.

GATE
- All tests pass; type-check and build; ui_check matrix (Student, Faculty, Facilities on sbu_demo and rhine_demo, 390 and 1440, light and dark) 0 overflow and 0 serious or critical. A keyboard-only run of the presenter shortcuts is described step by step. Screenshots reviewed and described honestly.

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```

## S5: Real screenshots, product page and pitch refresh

```text
Read docs/SHOWPIECE_BRIEF.md Section 11 and the existing docs/SUBMISSION/ files. Implement milestone S5. Add no features.

RULES FOR THIS SESSION
- Source of truth: docs/SHOWPIECE_BRIEF.md (look in docs/ or the workspace root), then docs/V3_PLATFORM_BRIEF.md and docs/PRODUCT_SPEC.md. Safety and honesty rules win on any conflict.
- The file aurora_visual_reference.html is a VISUAL SPECIFICATION. Open it, scrub the day, switch tenants, and read its drawing functions. Port the geometry and layout rules into React components. Do not embed that file and do not copy its fixtures.
- Every visual reads from the API (/viz/* or existing endpoints) and from nothing else. No visual component may import a fixture or a pack file. A visible "Simulation" label stays on every visual.
- Synthetic data only. No external sending of any kind. The persona selector is NOT authentication; enforce authorization on the server. /viz/* responses are computed for the current actor and tenant: no names or exact small counts the actor may not see.
- Hand-built SVG with small pure functions. At most d3-scale and d3-shape if truly needed; no heavy chart library. Geometry functions are pure TypeScript with unit tests.
- Graphics are accessible: role="img" with a computed aria-label summary and a visually hidden table equivalent; focusable named nodes; color never the only signal; reduced-motion equivalents.
- Keep the First Light tokens. No hex colors outside tokens.css (the reference uses literal colors for convenience; map them to tokens). No inline styles except CSS custom properties for computed geometry.
- Campus time and formats come from the tenant config. No hard-coded time zones, no Date#getHours or getMinutes, no "if tenant ==".
- Report honestly. Record only what you ran, with exact commands and results, in docs/IBM_BOB_USAGE.md and docs/BUILD_NOTES.md. Say plainly what you could not verify. Never write "verified" unless a command you ran proves it, and quote it. Do not describe a screenshot you did not look at.
- Work in order. Run each gate and fix failures before continuing. If you run low on budget, stop at a gate boundary and say what is next. Do not start a tier-B item before the tier-A items of the milestone pass.

S5 ITEMS
1. Regenerate the README screenshot strip from the REAL app (Signal flow and Today, Campus map, Event Spine as facilities and as student, a tenant switch to rhine_demo, Trust and Quality). Do not use the reference HTML for README images.
2. Rewrite docs/SUBMISSION/DEMO_SCRIPT_3MIN.md to follow the Section 11 storyboard with the real virtual times, clicks and presenter shortcuts; update SLIDES_OUTLINE.md and PROJECT_PAGE.md to use the new screenshots and the Before and after framing.
3. Update BOB_EVIDENCE.md truthfully: one entry per session since the last update, what Bob produced, what was verified, what was fixed elsewhere.
4. Add docs/RECORDING_NOTES.md: resolution, presenter shortcuts, how to reset and replay deterministically, a pre-flight checklist (tests, build, a full dry run), and what to say and not to say ("simulated", no live integration claims, no FERPA, no encryption, no measured benefits).
5. Final verification, every command run for real: pytest -v (count), frontend tests, type-check, build, the evals, ui_check matrix, visual_shots, and a dry run of the whole script on a clean database using only the engine path (no seed script). Quote the results and list any gap under "Not verified".

GATE
- Every command in item 5 ran and its result is quoted.

FINAL REPORT (end your last message with this)
1. A table of every numbered item with status (Done, Partial, Not done), evidence (file, test name, command) and caveats.
2. The exact commands you ran and their real results (test counts, type-check, build, ui_check, screenshot script).
3. For every screenshot you reviewed: the file name and what you actually saw. For any you could not view, say so.
4. Anything you could not verify, and why.
5. Tests you edited, and why.
6. Problems you noticed but did not change.
```
