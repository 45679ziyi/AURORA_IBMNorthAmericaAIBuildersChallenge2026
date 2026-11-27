# AURORA — 3-minute demo script (showpiece build)

Short version for recording. The whole day is simulated; say "simulated"
where it applies. Do **not** claim live integrations, FERPA, encryption or
measured time savings.

## Pre-flight (5 minutes before)

1. Backend: `cd backend && source .venv/bin/activate && uvicorn app.main:app --port 8000`
2. Frontend: `cd frontend && npm run dev`
3. Open `http://localhost:5173`, tenant **SBU Demo**, persona **Alex (Student)**.
4. Click **Start the day** in the global header. The Demo bar appears with a virtual clock.
5. Drag/advance to **12:20** (or use presenter key `4` then `→`). Leave the opening overlay to play once, or press **Skip**.
6. Check: Signal flow reads **11 processed / 2 decisions / 8 handled / 1 filtered**; Facilities (persona **Morgan**) has a campus map and two work items; Event Spine says **resolved**.

Presenter keys (desktop): `Space` play/pause, `→` next signal, `1` 10:05 incident, `2` 10:35 approval, `3` 11:40 Wi-Fi, `4` 12:15 Career Fair conflict, `P` next persona, `T` next tenant, `H` hide chrome, `C` caption, `?` legend.

## 0:00–0:15 | Before and after

**Say:** "A university is five systems and six offices. When anything changes, the student is the integrator. AURORA makes the invisible coordination visible."

**Show:** The opening overlay if it is still playing; otherwise the top of Today.

## 0:15–0:50 | The day plays

**Action:** Press `Space`. Let the clock move; the Signal flow counters climb.

**Say:** "Nine feeds, one day. Most signals are handled or filtered without bothering anyone. Today: eleven processed by 12:20 — two need a decision, eight handled, one filtered."

**Point:** "Shuttle Route 3 delayed" is filtered because it is not on Alex's route. "Rain 2 to 5 PM" is handled; the walking buffer adjusts, no card.

## 0:50–1:35 | One event, five roles

**Action:** Pause at **10:40**. Open **Facilities** (`P` until Morgan, or the persona switcher). Point at the campus map: cooling fault on JAV LH1, Wi-Fi zone, the student's route, the room-move arrow.

**Action:** Open **Event Spine** from the work item (or navigate to `/events/incident`).

**Say:** "One canonical event, five role lanes. Facilities proposes the room move. Watch what happens when Facilities tries to approve:"

**Point:** the red **DENIED** node and `POLICY_ROOM_REASSIGN_APPROVER` — "Facilities cannot approve a room reassignment. The server says no, and the visual says why."

**Action:** Switch to **Taylor (Academic Ops)**. Show the approval in the lane, then the green **Room moved** and the impact ribbon turning green. "The resolution reaches every role."

## 1:35–2:05 | A decision for the student

**Action:** Switch back to **Alex**, `/events/incident` or Today.

**Say:** "The Career Fair moved onto the same afternoon as CSE 316. The planner found the one window that works: 2:00–2:45, leave by 2:49."

**Point:** the Career Fair card and, on Today, the recommendation.

## 2:05–2:35 | Four universities, one build

**Action:** Press `T` to cycle tenants (or use the tenant switcher). Start the day for the new tenant if the bar is not running.

**Say:** "Same build. Rhine Valley: Berlin time, 24-hour clock, ECTS, different building names, different role vocabulary. The signal flow and map recompute from that tenant's own pack."

**Point:** 13:35 on the Rhine clock; the copy is 24-hour; role names change ("Examinations and Timetabling").

## 2:35–2:55 | Proof

**Action:** **Trust & Quality**.

**Say:** "Authorization: 300 of 300 cases. Prompt injection: 0 of 20. Tenant leakage: 0 of 50. Determinism: identical move sets. No send action exists anywhere in the code — a test asserts it."

## 2:55–3:00 | Close

**Say:** "Read-only. Advisory. Synthetic. A coordination layer for any university — built with IBM Bob, finished with the showpiece pass."

---

## Contingency

- If the clock is wrong or no Demo bar: click **Start the day** in the header; it reloads into the scenario.
- If a work item is missing: advance to 10:40 and refresh; the engine replays the timeline.
- If a tenant has no scenario: switch back to SBU and click **Start the day** again.
- If the presenter keys do nothing: click the page once (focus must not be in an input).
