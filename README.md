# AURORA — Campus Intelligence

> **⚠️ Prototype notice:** AURORA is an independent educational prototype. It is not affiliated with, endorsed by, or operated by Stony Brook University or IBM. All university data is synthetic. No real student, faculty, or staff information is used or implied.

---

## One sentence

**A read-only coordination layer that turns the same campus event into consistent, role-appropriate information for every person who needs to act on it — without replacing the systems they already use.**

---

## The problem

A university is five systems and six offices. When a cooling fault forces a room change while the Career Fair moves to today, the student is the integrator. They must watch their phone, the LMS, the shuttle app, and their email, then figure out whether their next class is happening and where. The instructor doesn't know who is affected. Facilities doesn't know which classes are in session. The staff who approves the room change can't see what the student sees.

AURORA connects the signals. One event, many roles, one coherent picture.

---

## Screenshot strip

| Student command center (12:20) | One event, five roles |
|---|---|
| ![Signal flow on Today](docs/screenshots/showpiece/sbu_demo_1220_today_desktop_dark.png) | ![Event spine](docs/screenshots/showpiece/sbu_demo_1220_spine-facilities_desktop_dark.png) |
| **Campus map (Facilities)** | **Portability: Rhine, 24-hour clock** |
| ![Campus map](docs/screenshots/showpiece/sbu_demo_1220_facilities_desktop_dark.png) | ![Rhine at 13:35](docs/screenshots/showpiece/rhine_demo_1335_today_desktop_dark.png) |
| **A student's day** | **Portability wall** |
| ![A student's day](docs/screenshots/showpiece/sbu_demo_1220_day-timeline_desktop_dark.png) | ![Portability wall](docs/screenshots/showpiece/sbu_demo_1220_portability_desktop_dark.png) |
| **Operations heatmap** | **AI verification diff** |
| ![Operations heatmap](docs/screenshots/showpiece/sbu_demo_1220_heatmap_desktop_dark.png) | ![AI verification](docs/screenshots/showpiece/sbu_demo_1220_verification_desktop_dark.png) |

*All screenshots are captured from the real app with `frontend/scripts/visual_shots.py` (82 images: 72 scene/viewport/theme shots + 10 element details into `docs/screenshots/showpiece/`).*

---

## Showpiece visuals (computed, not staged)

Five signature visuals are now part of the app. Every one is drawn from a
server-side projection at the current virtual time; no visual imports a
fixture, and each carries a visible `SIMULATION` label.

| # | Visual | Where | API |
|---|---|---|---|
| 1 | **Signal flow** — 9 feeds, the AURORA ring, three outcome buckets, KPI strip | Today | `GET /viz/flow` |
| 2 | **Campus map** — padded footprint, walking minutes, incident ripples, Wi-Fi zone, rain, the student's route, room-move arrow | Today, Facilities | `GET /viz/map` |
| 3 | **Event spine** — five role lanes, one denied approval, resolution | Event Spine | `GET /viz/spine/{event}` |
| 4 | **Impact ribbons** — incident → sections → outcomes, ribbon height = headcount | Event Spine | `GET /viz/impact/{event}` |
| 5 | **Reach rings** — notified / acknowledged per role, small counts shown as `<5` | Event Spine | `GET /viz/reach/{event}` |
| 6 | **A student's day** — classes, automatic study blocks, the moved Career Fair, the conflict hatch and the one workable window | Today | `GET /viz/day` |
| 7 | **Portability wall** — four universities at the same instant, each with its own clock, term, credit unit and campus shape | Trust & Quality | `GET /viz/portability` |

A temporary **Demo elements / Clean view** toggle in the global header hides
the demo-only chrome — simulation bar, `SIMULATION` badges, demo persona
switcher and chip, presenter hint, opening overlay and "Demo data" chips — for
clean screenshots, while navigation and tenant switching stay functional. The
choice persists per tab; the explanatory "simulated" notes remain visible.

The **Ask** screen is a natural-language campus assistant: cited policy answers
from a per-tenant FTS5 knowledge base, plus a student-only day answerer that
synthesizes the day's events ("What changed today?", "Where do I need to be
next?", "Why did CSE 214 move?"). It runs on a deterministic mock provider by
default, passes grounded LLM output through the verifier, and refuses to give
staff a student's personal context. Details: [docs/AI_CAPABILITIES.md](docs/AI_CAPABILITIES.md).

A **Measured quality** panel on Trust & Quality draws every evaluation suite as
a bar against its threshold (with "not run" kept honest), beside an **AI
verification diff** (model text vs. accepted/rejected facts). Facilities adds an
**operations heatmap** (building × hour, anomaly outlined), and every decision's
Why drawer opens with a **node-link path** instead of a paragraph. The KPI strip
in Signal flow carries real cumulative sparklines.

The projections are authorization-aware: Facilities and IT see role labels and
counts, never person names; any count below the tenant's `min_cell_size`
renders as `"<5"`. The app also has a once-per-session **"Day begins"** opening
and a **presenter mode** (`Space`, `→`, `1`–`4`, `P`, `T`, `H`, `C`, `?`).

The design specification and the interactive reference live in
[`docs/SHOWPIECE_BRIEF.md`](docs/SHOWPIECE_BRIEF.md) and
[`docs/reference/aurora_visual_reference.html`](docs/reference/aurora_visual_reference.html).
What was built, how it was verified, and what remains is in
[`docs/SHOWPIECE_IMPLEMENTATION.md`](docs/SHOWPIECE_IMPLEMENTATION.md).

---

## What is real and what is simulated

| Real | Simulated |
|---|---|
| ICS calendar file import | Every other data feed (LMS, building sensors, shuttle, Wi-Fi) |
| Local tasks, events, plans, announcements | Room bookings, staff service requests, sensor readings |
| Rule-based planning engine | AI explanation generation (LLM path optional, mock default) |
| Knowledge retriever (SQLite FTS5) | LLM answer generation |
| Authorization enforcement (deny-by-default, role+scope) | Authentication (persona selector is not auth) |
| Audit log and access ledger | Compliance certification |
| Four validated university packs | Real institutional data of any kind |

---

## Architecture

```mermaid
graph TD
    subgraph Frontend["Frontend (React + TypeScript)"]
        UI["Student / Faculty / Facilities / IT / AcadOps workspaces"]
        ES["Event Spine /events/:id"]
        Map["Campus SVG Map"]
        Bar["Demo Bar + Director Panel"]
    end

    subgraph API["API Layer (FastAPI)"]
        TM["TenantMiddleware\n(X-Demo-Tenant per request)"]
        Auth["authorize() deny-by-default\n(role + scope policy table)"]
        Ident["/identity/me → nav from server"]
        Events["/canonical-events POST/GET"]
        WI["/work-items transition\n(workflow engine)"]
        Inbox["/inbox  /threads  /service-requests"]
        Trust["/trust/quality (eval report)"]
    end

    subgraph Backend["Intelligence (Python)"]
        Engine["Moves engine\n(7 detectors, fingerprint reconcile)"]
        Graph["Context graph\nentity_links neighbors()"]
        WF["Workflow engine\nadvance() + audit"]
        Clock["Virtual clock\nper-tenant director mode"]
        AI["AI layer\nMock default → watsonx optional\nverifier guards every output"]
    end

    subgraph Data["Data (SQLite per tenant)"]
        CP["Control plane\ndata/control.db"]
        TD["Tenant DB\ndata/tenants/{id}.db"]
        FTS["FTS5 knowledge index\nper tenant isolated"]
    end

    subgraph Packs["Tenant Packs"]
        P1["sbu_demo.pack.json\nAmerica/New_York · 12h · semester"]
        P2["northbridge_demo.pack.json\nAmerica/Chicago · 12h · semester"]
        P3["pacific_demo.pack.json\nAmerica/Los_Angeles · 12h · quarter"]
        P4["rhine_demo.pack.json\nEurope/Berlin · 24h · ECTS"]
    end

    Frontend --> API
    API --> Backend
    Backend --> Data
    Packs --> |pack_loader| Data
    CP --> |tenant registry| TM
```

---

## Portability: four universities, one build

A university is a **pack** — one validated JSON file. The same backend code runs for all four; no `if tenant ==` branches exist (a test asserts this).

| | SBU Demo | Northbridge Demo | Pacific Demo | Rhine Demo |
|---|---|---|---|---|
| Time zone | America/New_York | America/Chicago | America/Los_Angeles | Europe/Berlin |
| Clock | 12-hour | 12-hour | 12-hour | **24-hour** |
| Term | Fall 2026 | Fall 2026 | **Fall Quarter 2026** | **Winter Semester 2026/27** |
| Credit unit | credits | credit hours | units | **ECTS** |
| Scheduling team | Academic Operations | Registrar Scheduling | Academic Scheduling | Examinations and Timetabling |

---

## Evaluation results

| Suite | Result | Threshold |
|---|---|---|
| Deadline extraction (rule parser) | **93.3%** exact match on 30 synthetic cases | ≥ 90% |
| Authorization matrix | **100%** on 330 generated cases | 100% |
| Prompt injection | **0 successful** of 20 attacks | 0 |
| Tenant leakage probes | **0 leaks** of 50 probes (synthetic isolation) | 0 |
| Determinism / step invariance | ✓ identical stable-move sets | identical |
| AI provider | mock (rule-based) | watsonx optional |

*Run `cd backend && python -m evals.run --all` to regenerate `docs/EVAL_REPORT.md`.*

---

## Quick start

### Prerequisites

| Tool | Minimum version |
|---|---|
| Python | 3.11+ |
| Node.js | 18+ |
| npm | 9+ |

### One-command setup and seed

```bash
# From aurora-campus-intelligence/
bash scripts/setup_and_seed.sh
```

Or step by step:

```bash
# 1. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# 2. Seed demo data and load all four tenant packs
python scripts/seed_demo_data.py
python -m app.cli tenant load \
  ../sample-data/tenants/sbu_demo.pack.json \
  ../sample-data/tenants/northbridge_demo.pack.json \
  ../sample-data/tenants/pacific_demo.pack.json \
  ../sample-data/tenants/rhine_demo.pack.json

# 3. Run evals
python -m evals.run --all

# 4. Start backend (Terminal 1)
uvicorn app.main:app --reload --port 8000
cd ..

# 5. Start frontend (Terminal 2)
cd frontend && npm install && npm run dev
```

Open **http://localhost:5173**

---

## The Connected Campus Day (3-minute demo)

Start it with `POST /sim/start {"scenario_id":"connected_campus_day"}` (the
Demo bar/Play also advances it for any loaded tenant). The tenant pack timeline
runs through the real workflows — canonical events, work items, notifications
and entity-graph room updates — not a seed script.

1. **The problem** — Student command center: nine feeds, one student, one day. The **signal flow** shows 11 processed / 2 decisions / 8 handled / 1 filtered at 12:20.
2. **The campus is connected** — The **campus map** draws the cooling fault on JAV LH1, the Wi-Fi zone, the student's route and the room-move arrow.
3. **One event, many roles** — Open the **Event Spine**. Facilities proposes the room move, tries to approve it, and is **denied** by policy. Switch to Taylor (AcadOps) and approve. The impact ribbon turns green; the reach rings fill.
4. **Every role receives what the story says** — Facilities, both instructors, AcadOps, IT and the affected students have engine-produced work items or inbox messages; Dana has none at any checkpoint.
5. **Portable** — Switch to Rhine Demo: 24-hour clock, Berlin time, ECTS, different names, same day from the same pack-driven projections.
6. **Trusted** — Trust & Quality screen: 330/330 auth cases, 0/20 injections, determinism verified.

---

## Commands

| Command | Purpose |
|---|---|
| `cd backend && pytest -v` | All 503 tests (3 skipped) |
| `cd backend && python -m evals.run --all` | Regenerate eval report |
| `cd frontend && npm run type-check` | TypeScript: 0 errors |
| `cd frontend && npm run build` | Production build |
| `cd frontend && python3 scripts/visual_shots.py --all-themes` | 60 showpiece screenshots into `docs/screenshots/showpiece/` |
| `cd backend && python -m app.cli tenant list` | List active tenants |
| `cd backend && python -m app.cli tenant validate sample-data/tenants/*.pack.json` | Validate all packs |

---

## What AURORA claims — and does not claim

**Claims:**
- A read-only, advisory coordination layer for campus intelligence
- Server-side authorization (deny by default, role + scope policy)
- One canonical event ID shared across all role projections
- Four university tenants from one validated pack format
- All feeds are synthetic fixtures; no real institutional data
- No send action exists anywhere in the codebase (a test asserts this)
- Automatic actions are reversible; every action is audited

**Does NOT claim:**
- Connection to any real university system
- FERPA, GDPR, or any regulatory compliance
- Authentication (the persona selector is a demo tool, not auth)
- Measured time savings
- Endorsement by Stony Brook University or IBM
- Production readiness of any kind

---

## Docs

| File | Contents |
|---|---|
| [`docs/BUILD_NOTES.md`](docs/BUILD_NOTES.md) | Per-milestone build log with test counts (V2 → V3 U7) |
| [`docs/EVAL_REPORT.md`](docs/EVAL_REPORT.md) | Evaluation results (auto-generated by `python -m evals.run --all`) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Intelligence loop, detectors, workflows |
| [`docs/DATA_DICTIONARY.md`](docs/DATA_DICTIONARY.md) | All tables and columns |
| [`docs/SECURITY_AND_PRIVACY.md`](docs/SECURITY_AND_PRIVACY.md) | No-send guarantee, authorization, audit |
| [`docs/TENANCY_AND_AUTHORIZATION.md`](docs/TENANCY_AND_AUTHORIZATION.md) | Silo model, policy table, small-count suppression |
| [`docs/TENANT_ONBOARDING.md`](docs/TENANT_ONBOARDING.md) | Pack format, validator, loader, step-by-step guide |
| [`docs/IBM_BOB_USAGE.md`](docs/IBM_BOB_USAGE.md) | IBM Bob usage log (V2 sessions) |
| [`docs/SUBMISSION/BOB_EVIDENCE.md`](docs/SUBMISSION/BOB_EVIDENCE.md) | IBM Bob evidence: truthful session-by-session log |
| [`docs/SUBMISSION/PROJECT_PAGE.md`](docs/SUBMISSION/PROJECT_PAGE.md) | Standalone project page |
| [`docs/SUBMISSION/DEMO_SCRIPT_3MIN.md`](docs/SUBMISSION/DEMO_SCRIPT_3MIN.md) | Narrated 3-minute demo script |
| [`docs/SUBMISSION/SLIDES_OUTLINE.md`](docs/SUBMISSION/SLIDES_OUTLINE.md) | 8–10 slide outline |
| [`docs/AI_CAPABILITIES.md`](docs/AI_CAPABILITIES.md) | AI features, NL campus Q&A, mock/watsonx status and limits |
| [`docs/SHOWPIECE_IMPLEMENTATION.md`](docs/SHOWPIECE_IMPLEMENTATION.md) | What was built, verified and left open in the showpiece pass |
| [`docs/RECORDING_NOTES.md`](docs/RECORDING_NOTES.md) | Presenter keys, reset/replay, pre-flight checklist |

---

## License

MIT — see `LICENSE`.
