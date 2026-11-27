"""
Scenario loader and seed manager.

Reads a JSON fixture from sample-data/scenarios/<id>.json and seeds the demo
user's calendar events, tasks, and announcements relative to the anchor date.

The anchor date is the next Tuesday on or after *now* in America/New_York.

NEVER reads the fixture's 'relevant' field in production code.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import pytz
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.models import (
    Announcement,
    CalendarEvent,
    CampusEvent,
    SimState,
    Task,
)

# Fixtures live two levels above the backend package
_SCENARIOS_DIR = (
    Path(__file__).parent.parent.parent.parent.parent / "sample-data" / "scenarios"
)
_CAMPUS_TZ = pytz.timezone("America/New_York")


# ─── Anchor date ──────────────────────────────────────────────────────────────

def get_anchor_date(scenario: dict, now: datetime, tz=None) -> date:
    """Return the next Tuesday on or after *now* in the tenant timezone.

    ``tz`` defaults to the legacy New York campus zone for old callers/tests.
    """
    zone = tz or _CAMPUS_TZ
    local_now = now.astimezone(zone).date()
    days_ahead = (1 - local_now.weekday()) % 7  # 1 = Tuesday
    return local_now + timedelta(days=days_ahead)


# ─── Time helpers ─────────────────────────────────────────────────────────────

def _local_hhmm_to_utc(anchor: date, hhmm: str, day_offset: int = 0, tz=None) -> datetime:
    """Convert 'HH:MM' on anchor+day_offset in the tenant timezone to UTC."""
    h, m = map(int, hhmm.split(":"))
    target = anchor + timedelta(days=day_offset)
    zone = tz or _CAMPUS_TZ
    local_dt = zone.localize(datetime(target.year, target.month, target.day, h, m))
    return local_dt.astimezone(timezone.utc)


def tenant_timezone(db: Session):
    """Return the tenant's pytz timezone from its config (legacy fallback: NY)."""
    from app.models.models import TenantConfig
    cfg = db.query(TenantConfig).first()
    if cfg is None or not cfg.timezone:
        return _CAMPUS_TZ
    try:
        return pytz.timezone(cfg.timezone)
    except Exception:
        return _CAMPUS_TZ


# ─── Load ─────────────────────────────────────────────────────────────────────

def load_scenario(scenario_id: str) -> dict:
    """Read and parse the JSON fixture from sample-data/scenarios/<id>.json."""
    path = _SCENARIOS_DIR / f"{scenario_id}.json"
    if not path.exists():
        raise FileNotFoundError(f"Scenario fixture not found: {path}")
    return json.loads(path.read_text())


# ─── Seed ─────────────────────────────────────────────────────────────────────

def seed_scenario(db: Session, scenario: dict, anchor: date, tz=None) -> None:
    """
    Clear existing scenario-tagged rows for the demo user, then seed fresh rows
    from the fixture relative to *anchor*.

    Sources:
      - commitments  → CalendarEvent (source_type='scenario')
      - saved_events → CalendarEvent (source_type='scenario')
      - tasks        → Task (provenance='scenario')
    """
    user_id = settings.demo_user_id
    scenario_id = scenario["id"]
    zone = tz or _CAMPUS_TZ

    # Clear old scenario data
    reset_scenario(db)

    # ── Seed class commitments ─────────────────────────────────────────────
    for c in scenario.get("commitments", []):
        start_utc = _local_hhmm_to_utc(anchor, c["start"], tz=zone)
        end_utc = _local_hhmm_to_utc(anchor, c["end"], tz=zone)
        event = CalendarEvent(
            user_id=user_id,
            title=c["title"],
            description=f"Course: {c.get('course', '')}",
            start_at_utc=start_utc,
            end_at_utc=end_utc,
            location_text=c.get("room"),
            event_type="class",
            source_type="scenario",
            source_reference=c["id"],  # commitment id for signal matching
        )
        db.add(event)

    # ── Seed saved events ──────────────────────────────────────────────────
    for ev in scenario.get("saved_events", []):
        when = ev.get("when", {})
        day_offset = when.get("day_offset", 0)
        start_utc = _local_hhmm_to_utc(anchor, when["start"], day_offset, tz=zone)
        end_utc = _local_hhmm_to_utc(anchor, when["end"], day_offset, tz=zone)
        event = CalendarEvent(
            user_id=user_id,
            title=ev["title"],
            start_at_utc=start_utc,
            end_at_utc=end_utc,
            location_text=ev.get("room"),
            event_type="other",
            source_type="scenario",
            source_reference=ev["id"],  # event id for signal matching
        )
        db.add(event)

    # ── Seed campus events (fair that moved onto today) ──────────────────
    for ce in scenario.get("campus_events", []):
        existing = db.get(CampusEvent, ce["id"])
        if existing is not None:
            db.delete(existing)
            db.flush()
        when = ce.get("when", {})
        start_utc = _local_hhmm_to_utc(anchor, when.get("start", "14:00"),
                                       when.get("day_offset", 0), tz=zone)
        end_utc = _local_hhmm_to_utc(anchor, when.get("end", "17:00"),
                                     when.get("day_offset", 0), tz=zone)
        db.add(CampusEvent(
            id=ce["id"],
            title=ce.get("title", "Campus event"),
            description=ce.get("description", "Synthetic demo event"),
            start_at_utc=start_utc,
            end_at_utc=end_utc,
            location_text=ce.get("room"),
            source_title="AURORA demo calendar",
            source_url="https://events.example.invalid/demo",
            is_demo_data=True,
        ))

    # ── Seed tasks ─────────────────────────────────────────────────────────
    for t in scenario.get("tasks", []):
        due = t.get("due", {})
        day_offset = due.get("day_offset", 0)
        due_utc = _local_hhmm_to_utc(anchor, due["time"], day_offset, tz=zone) if due else None
        task = Task(
            id=t["id"],           # preserve fixture ID so detector keys are stable
            user_id=user_id,
            title=t["title"],
            course_label=t.get("course"),
            due_at_utc=due_utc,
            estimated_minutes=t.get("est_minutes", 30),
            priority="normal",
            status="todo",
            source_type="approved_connector",  # distinguish from legacy 'demo' tasks (D1)
            source_signal_id=None,
            provenance="scenario",
        )
        db.add(task)

    db.commit()


# ─── Reset ────────────────────────────────────────────────────────────────────

def reset_scenario(db: Session) -> None:
    """Delete all rows tagged with scenario provenance for the demo user.

    D3 fix: also delete aurora_block CalendarEvents so repeated starts
    don't accumulate extra blocks.

    D1 fix: legacy demo tasks (source_type='demo') are filtered out in
    world.py when a scenario is active (filtered by provenance/source_type),
    so they do not need to be deleted or modified here.
    """
    from app.models.models import Move, Signal  # avoid circular at module level

    user_id = settings.demo_user_id

    # Delete scenario-seeded class/saved events
    db.query(CalendarEvent).filter(
        CalendarEvent.user_id == user_id,
        CalendarEvent.source_type == "scenario",
    ).delete(synchronize_session=False)

    # D3: delete aurora_blocks created by previous scenario runs
    db.query(CalendarEvent).filter(
        CalendarEvent.user_id == user_id,
        CalendarEvent.source_type == "aurora_block",
    ).delete(synchronize_session=False)

    # Delete scenario-seeded tasks (D1: these now use source_type='approved_connector'
    # with provenance='scenario' to distinguish them from legacy demo tasks)
    db.query(Task).filter(
        Task.user_id == user_id,
        Task.provenance == "scenario",
    ).delete(synchronize_session=False)

    db.query(Announcement).filter(
        Announcement.user_id == user_id,
        Announcement.source_type == "demo",
        # We tag scenario announcements with source_url='scenario'
        Announcement.source_url == "scenario",
    ).delete(synchronize_session=False)

    db.query(Signal).delete(synchronize_session=False)
    db.query(Move).delete(synchronize_session=False)

    db.commit()


# ─── SimState helpers ─────────────────────────────────────────────────────────

def get_or_create_sim_state(db: Session) -> SimState:
    """Return the single SimState row; create with defaults if absent."""
    state = db.get(SimState, 1)
    if state is None:
        state = SimState(id=1)
        db.add(state)
        db.commit()
        db.refresh(state)
    return state


# ─── Connected Campus Day (pack scenario) ────────────────────────────────────
#
# The V3/U-series fixture format above is signal-driven and student-only.  The
# tenant packs carry a richer "Connected Campus Day" timeline that walks every
# role through one canonical incident.  This adapter exposes that pack scenario
# through the same shape ``seed_scenario`` and ``build_world`` already consume,
# so ``POST /sim/start {scenario_id:"connected_campus_day"}`` can run on any
# loaded tenant without a seed script.

def _pack_viz(db: Session) -> dict:
    from app.models.models import TenantConfig
    cfg = db.query(TenantConfig).first()
    if cfg is None:
        raise FileNotFoundError("Tenant config not loaded")
    try:
        extra = json.loads(cfg.extra_json or "{}")
    except (json.JSONDecodeError, TypeError):
        extra = {}
    return extra.get("viz", {})


def load_day_scenario(db: Session) -> dict:
    """Build a seed-compatible scenario from the tenant pack's timeline."""
    viz = _pack_viz(db)
    pack_scen = viz.get("scenario") or {}
    if not pack_scen:
        raise FileNotFoundError("This tenant pack has no Connected Campus Day scenario")

    rooms = {r["id"]: r for r in (viz.get("rooms") or [])}
    sections = {s["id"]: s for s in (viz.get("sections") or [])}
    courses = {c["id"]: c for c in (viz.get("courses") or [])}
    selected = {
        key: sections.get(sid)
        for key, sid in (pack_scen.get("sections") or {}).items()
    }
    room_keys = pack_scen.get("rooms") or {}

    def section_course(sec: dict) -> str:
        course = courses.get(sec.get("course_id"), {})
        return course.get("code") or (sec.get("course_id") or sec.get("id", "")).replace("-", " ")

    def section_title(sec: dict) -> str:
        course = courses.get(sec.get("course_id"), {})
        return course.get("title") or course.get("code") or sec.get("id", "")

    commitments = []
    for key in ("s1", "s2", "s3"):
        sec = selected.get(key)
        if not sec:
            continue
        meeting = (sec.get("meetings") or [{}])[0]
        # s1 has been moved to room_b and s2 to room_c by the day's decisions.
        room_id = section_room = meeting.get("room_id")
        if key == "s1":
            room_id = room_keys.get("room_b", room_id)
        elif key == "s2":
            room_id = room_keys.get("room_c", room_id)
        room = rooms.get(room_id, {})
        commitments.append({
            "id": f"c-{key}",
            "title": f"{section_course(sec)} · {section_title(sec)}",
            "course": section_course(sec),
            "start": meeting.get("start", "10:00"),
            "end": meeting.get("end", "11:20"),
            "room": room.get("name", room_id),
        })

    event_building = (pack_scen.get("buildings") or {}).get("event", "SAC")
    fair_event = next(
        (e for e in (viz.get("campus_events") or []) if e.get("id") == "ev-fair"),
        {"title": "Fall Career Fair", "start": "14:00", "duration_min": 180},
    )
    fair_start = fair_event.get("start", "14:00")
    h, m = map(int, fair_start.split(":"))
    end_minutes = h * 60 + m + int(fair_event.get("duration_min", 180))
    fair_end = f"{(end_minutes // 60) % 24:02d}:{end_minutes % 60:02d}"

    return {
        "id": "connected_campus_day",
        "title": "The Connected Campus Day",
        "description": "One cooling fault, two sections, five roles and one fair that moved.",
        "timezone": None,
        "day": {"start": "07:30", "end": "20:00"},
        "persona": {"name": "Alex", "start_place": (pack_scen.get("buildings") or {}).get("library", "MEL")},
        "walking_buffer_minutes": 3,
        "buildings": [
            {"id": b["id"], "name": b.get("name", b["id"])}
            for b in (viz.get("buildings") or [])
        ],
        "walking_minutes": viz.get("walking_minutes") or {},
        "covered_routes": viz.get("covered_routes") or [],
        "rooms": [
            {
                "id": r["id"],
                "building": r.get("building_id"),
                "name": r.get("name", r["id"]),
                "capacity": r.get("capacity", 0),
                "kind": r.get("kind", "room"),
                "available": r.get("available", True),
            }
            for r in (viz.get("rooms") or [])
        ],
        "commitments": commitments,
        "campus_events": [{
            "id": "ev-fair",
            "title": fair_event.get("title", "Fall Career Fair"),
            "when": {"day_offset": 0, "start": fair_start, "end": fair_end},
            "room": event_building,
        }],
        "saved_events": [{
            "id": "ev-fair",
            "title": fair_event.get("title", "Fall Career Fair"),
            "when": {"day_offset": 0, "start": fair_start, "end": fair_end},
            "room": f"{event_building}",
        }],
        "tasks": [{
            "id": "task-assignment-3",
            "title": "CSE 214 Assignment 3",
            "course": "CSE 214",
            "due": {"day_offset": 0, "time": "23:59"},
            "est_minutes": 120,
        }],
        # No legacy feed signals: the pack timeline drives /viz and /sim steps.
        "timeline": [],
        "expected": pack_scen.get("expected") or {},
        "expected_moves": [],
        "expected_filtered_signals": 2,
        "config": {"scenario": pack_scen, "buildings": viz.get("buildings") or []},
        # Kept for world.py / detectors that expect these keys.
        "teammates": [],
        "room_availability": {},
    }


def resolve_scenario(db: Session, scenario_id: str) -> dict:
    """Return the scenario for *scenario_id* — pack days or legacy fixtures."""
    if scenario_id == "connected_campus_day":
        return load_day_scenario(db)
    return load_scenario(scenario_id)
