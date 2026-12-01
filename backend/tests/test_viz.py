"""Showpiece visual projections and the Connected Campus Day runner.

These tests run against a real tenant pack (no mocks of the projection code)
and pin the numbers the reference visual shows:
  - sbu_demo at 12:20: 11 processed / 2 decisions / 8 handled / 1 filtered
  - rhine_demo at 13:35: 13 / 2 / 9 / 2
  - the Room reassignment denial is policy-driven, and facilities never sees a
    person name in the spine projection.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path

import pytz
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.tenancy import ActorContext
from app.models.models import Base, Person, SimState, TenantConfig
from app.services.campus import viz as viz_service
from app.services.campus.day_runner import run_day_steps

_PACK_DIR = Path(__file__).parents[2] / "sample-data" / "tenants"
_ANCHOR = date(2026, 12, 1)


def _pack(name: str) -> dict:
    return json.loads((_PACK_DIR / f"{name}.pack.json").read_text())


def _seed_tenant(db, name: str) -> dict:
    pack = _pack(name)
    t = pack["tenant"]
    extra = {k: v for k, v in t.items()}
    extra["viz"] = {
        "buildings": pack.get("buildings", []),
        "walking_minutes": pack.get("walking_minutes", {}),
        "covered_routes": pack.get("covered_routes", []),
        "sections": pack.get("sections", []),
        "rooms": pack.get("rooms", []),
        "campus": pack.get("campuses", []),
        "scenario": pack.get("scenario", {}),
        "campus_events": pack.get("campus_events", []),
    }
    db.add(TenantConfig(
        tenant_id=t["id"],
        timezone=t["timezone"],
        clock=t.get("clock", "12h"),
        week_start=t.get("week_start", "sunday"),
        credit_unit=t.get("credit_unit", "credits"),
        role_vocabulary=json.dumps(t.get("role_vocabulary", {})),
        min_cell_size=5,
        extra_json=json.dumps(extra),
    ))
    # Personas and the expected audience members must exist for role labels.
    people = pack.get("people", {})
    seen = set()
    for group in ("faculty", "staff", "students"):
        for p in people.get(group, []):
            if p["id"] in seen:
                continue
            seen.add(p["id"])
            db.add(Person(id=p["id"], display_name=p.get("display", p["id"]),
                          role=p.get("role", group.rstrip("s"))))
    for key, ps in (pack.get("personas") or {}).items():
        pid = ps.get("person_id", key)
        if pid not in seen:
            seen.add(pid)
            db.add(Person(id=pid, display_name=ps.get("display", key),
                          role=ps.get("role", "student")))
        if key != pid:
            db.add(Person(id=key, display_name=ps.get("display", key),
                          role=ps.get("role", "student")))
    db.add(SimState(id=1, mode="scenario", scenario_id="connected_campus_day",
                    anchor_date=_ANCHOR.isoformat(), virtual_now=None))
    db.commit()
    return pack


@pytest.fixture()
def session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    with engine.connect() as conn:
        conn.execute(text(
            "CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_chunks_fts "
            "USING fts5(chunk_id UNINDEXED, text, tokenize='porter unicode61')"
        ))
        conn.commit()
    SL = sessionmaker(bind=engine)
    db = SL()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


def test_flow_counts_match_the_reference(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="12:20")
    data = viz_service.flow(ctx)
    assert data["counts"] == {"processed": 11, "decision": 2, "handled": 8, "filtered": 1}
    assert data["now"] == "12:20"
    assert {s["outcome"] for s in data["signals"]} == {"decision", "handled", "filtered"}


def test_flow_counts_for_rhine_at_1335(session):
    _seed_tenant(session, "rhine_demo")
    ctx = viz_service.load_day(session, at="13:35")
    data = viz_service.flow(ctx)
    assert data["counts"] == {"processed": 13, "decision": 2, "handled": 9, "filtered": 2}


def test_map_incident_then_resolved_room(session):
    _seed_tenant(session, "sbu_demo")
    during = viz_service.map_view(viz_service.load_day(session, at="10:10"))
    assert during["incident"]["state"] == "active"
    assert during["sections"]["s1"]["room"] == "JAV LH1"
    after = viz_service.map_view(viz_service.load_day(session, at="12:20"))
    assert after["incident"]["state"] == "resolved"
    assert after["sections"]["s2"]["room"] == "CS LH2"
    assert after["move"]["state"] == "applied"


def test_spine_has_policy_denial_and_staff_projection(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="10:30")
    staff = viz_service.spine(ctx, "incident", ActorContext("facilities_morgan", "facilities", "sbu_demo"))
    assert staff["denied"][0]["reason_code"] == "POLICY_ROOM_REASSIGN_APPROVER"
    assert staff["status"] == "in progress"
    # Facilities sees counts only: no person names leak into the lane chips.
    subs = " ".join(n["sub"] for n in staff["nodes"])
    assert "Morgan" not in subs
    assert "Taylor" not in subs

    student = viz_service.spine(ctx, "incident", ActorContext("student_alex", "student", "sbu_demo"))
    assert any("Taylor" in n["sub"] for n in student["nodes"])


def test_impact_total_and_suppression(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="12:20")
    impact = viz_service.impact(ctx, "incident")
    assert impact["total"] == 168
    assert impact["outcomes"][1]["state"] == "applied"
    reach = viz_service.reach(ctx, "incident", ActorContext("student_alex", "student", "sbu_demo"))
    small = [r for r in reach["rows"] if r["role"] in ("Faculty", "Facilities", "Academic Operations")]
    assert all(r["count"] == "<5" and r["suppressed"] for r in small)
    students = next(r for r in reach["rows"] if r["role"] == "Students")
    assert students["count"] == 19


def test_day_runner_produces_cross_role_content(session, monkeypatch):
    """Facilities, AcadOps, Faculty, IT and affected students all receive
    engine-produced records; Dana receives none."""
    pack = _seed_tenant(session, "sbu_demo")
    from app.services.campus.scenario import load_day_scenario

    scenario = load_day_scenario(session)
    tz = pytz.timezone(pack["tenant"]["timezone"])
    # Advance through the afternoon so every step has fired.
    run_day_steps(session, scenario, _ANCHOR, tz, datetime(2026, 12, 1, 23, 0, tzinfo=timezone.utc))

    from app.models.models import Notification, WorkItem

    notif = {n.recipient_person_id for n in session.query(Notification).all()}
    work = {w.owner_person_id for w in session.query(WorkItem).all()}
    assert "facilities_morgan" in notif
    assert "acadops_taylor" in notif
    assert "faculty_jordan" in notif
    assert "it_casey" in notif
    assert "student_alex" in notif
    assert "student_dana" not in notif
    assert "facilities_morgan" in work
    # Academic Operations owns no work item row, but the room reassignment is
    # in their scope and their decision is recorded as a transition.
    assert any(w.workflow_type == "room_reassignment" for w in session.query(WorkItem).all())
    from app.models.models import WorkItemTransition
    approvers = {t.actor_id for t in session.query(WorkItemTransition).all()}
    assert "acadops_taylor" in approvers

    # The incident is resolved by the approval and the reassignment applied.
    statuses = {(w.workflow_type, w.status) for w in session.query(WorkItem).all()}
    assert ("incident_response", "resolved") in statuses
    assert ("room_reassignment", "applied") in statuses


def test_calendar_event_times_serialize_with_utc_offset():
    """SQLite stores naive datetimes; the API must not hand the browser a
    timestamp that JavaScript will reinterpret in the viewer's local zone."""
    from app.schemas.schemas import CalendarEventRead

    read = CalendarEventRead(
        id="e1", user_id="u1", title="CSE 214", description=None,
        start_at_utc=datetime(2026, 12, 1, 15, 0),
        end_at_utc=datetime(2026, 12, 1, 16, 20),
        location_text="JAV LH1", event_type="class", source_type="scenario",
        source_reference="c-s1",
        last_synced_at=datetime(2026, 12, 1, 12, 0),
    )
    dumped = read.model_dump(mode="json")
    assert dumped["start_at_utc"].endswith("+00:00")
    assert dumped["end_at_utc"].endswith("+00:00")


def test_day_view_classes_blocks_and_conflict(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="12:20")
    day = viz_service.day_view(ctx)
    assert [c["label"] for c in day["classes"]] == ["CSE 214", "MAT 203", "CSE 316"]
    assert day["classes"][1]["room"] == "CS LH2"
    assert len(day["blocks"]) >= 1
    assert day["window"] is not None
    assert day["conflict"] is not None
    assert day["deadline"]["time"] == "23:59"


def test_heatmap_marks_the_incident_cell(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="10:20")
    heat = viz_service.heatmap(ctx)
    assert len(heat["cells"]) == len(heat["buildings"]) * len(heat["hours"])
    anomalies = [c for c in heat["cells"] if c["anomaly"]]
    assert anomalies, "the incident building/hour must be outlined"
    assert all(c["building"] == "JAV" for c in anomalies)
    assert heat["anomaly_label"] == "Cooling fault"


def test_why_path_and_verification_diff(session):
    _seed_tenant(session, "sbu_demo")
    ctx = viz_service.load_day(session, at="10:40")
    from app.core.tenancy import ActorContext as AC
    why = viz_service.why_path(ctx, "incident", AC("student_alex", "student", "sbu_demo"))
    labels = [n["label"] for n in why["nodes"]]
    assert labels == ["You", "CSE 214", "JAV LH1", "Cooling fault"]
    assert len(why["edges"]) == 3

    diff = viz_service.verification_diff(ctx, "incident")
    assert "27.8 °C" in diff["model_text"]
    assert all(f["status"] == "verified" for f in diff["facts"])
    assert diff["rejected"][0]["value"] == "LE 201"
    assert "mock" in diff["fallback"]


def test_tenant_clocks_are_isolated():
    from app.core.clock import (
        get_now, set_current_tenant, set_tenant_virtual_now, set_virtual_now,
    )
    from datetime import datetime, timezone

    a = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
    b = datetime(2026, 12, 1, 18, 0, tzinfo=timezone.utc)
    set_virtual_now(None)
    set_tenant_virtual_now("sbu_demo", a)
    set_tenant_virtual_now("rhine_demo", b)
    try:
        set_current_tenant("sbu_demo")
        assert get_now() == a
        set_current_tenant("rhine_demo")
        assert get_now() == b
        set_current_tenant("pacific_demo")
        # No clock for this tenant → falls back to the real clock, never A/B.
        assert get_now() not in (a, b)
    finally:
        set_current_tenant(None)
        set_tenant_virtual_now("sbu_demo", None)
        set_tenant_virtual_now("rhine_demo", None)


def test_spine_classifies_a_real_canonical_event(session):
    _seed_tenant(session, "sbu_demo")
    from app.models.models import CanonicalEvent
    session.add(CanonicalEvent(
        id="ce_test_wifi", tenant_id="sbu_demo", type="service_disruption",
        status="open", idempotency_key="viz-test-wifi", source_record_id="e07",
    ))
    session.commit()
    from app.core.tenancy import ActorContext as AC
    ctx = viz_service.load_day(session, at="13:40")
    wifi = viz_service.spine(ctx, "ce_test_wifi", AC("facilities_morgan", "facilities", "sbu_demo"))
    assert wifi["title"].startswith("Wi-Fi degraded")
    assert len(wifi["lanes"]) == 3
    assert wifi["status"] == "resolved"


@pytest.mark.parametrize("tenant", ["sbu_demo", "northbridge_demo", "pacific_demo", "rhine_demo"])
def test_connected_day_replays_on_every_tenant(session, tenant):
    """The golden day runs through the engine on all four packs."""
    pack = _seed_tenant(session, tenant)
    from app.services.campus.scenario import load_day_scenario
    from app.core.clock import set_current_tenant, set_tenant_virtual_now

    scenario = load_day_scenario(session)
    tz = pytz.timezone(pack["tenant"]["timezone"])
    noon_local = tz.localize(datetime(2026, 12, 1, 12, 20))
    set_current_tenant(tenant)
    set_tenant_virtual_now(tenant, noon_local)
    try:
        run_day_steps(session, scenario, _ANCHOR, tz, noon_local)
        from app.models.models import Notification, WorkItem

        statuses = {(w.workflow_type, w.status) for w in session.query(WorkItem).all()}
        assert ("incident_response", "resolved") in statuses
        assert ("room_reassignment", "applied") in statuses

        recipients = {n.recipient_person_id for n in session.query(Notification).all()}
        assert "facilities_morgan" in recipients
        assert "acadops_taylor" in recipients
        assert "student_dana" not in recipients

        ctx = viz_service.load_day(session, at="12:20")
        counts = viz_service.flow(ctx)["counts"]
        assert counts["decision"] == 2
        assert counts["processed"] >= 8
        assert viz_service.map_view(ctx)["incident"]["state"] == "resolved"
    finally:
        set_current_tenant(None)
        set_tenant_virtual_now(tenant, None)


def test_task_and_notification_times_serialize_with_utc_offset():
    from app.schemas.schemas import TaskRead
    from app.api.v1.inbox import NotificationRead

    task = TaskRead(
        id="t1", user_id="u1", title="Assignment", description=None,
        course_label="CSE 214", due_at_utc=datetime(2026, 12, 1, 23, 59),
        estimated_minutes=120, priority="normal", status="todo",
        source_type="scenario", source_url=None, provenance="scenario",
        created_at=datetime(2026, 12, 1, 12, 0), updated_at=datetime(2026, 12, 1, 12, 0),
    )
    notif = NotificationRead(
        id="n1", canonical_event_id=None, work_item_id=None,
        recipient_person_id="student_alex", kind="incident_status",
        title="Cooling fault", body="", why=[], state="unread",
        requires_ack=False, data_origin="synthetic",
        created_at=datetime(2026, 12, 1, 17, 20), read_at=None,
    )
    td = task.model_dump(mode="json")
    nd = notif.model_dump(mode="json")
    assert td["due_at_utc"].endswith("+00:00")
    assert nd["created_at"] == "2026-12-01T17:20:00+00:00"


def test_faculty_overview_scopes_to_taught_sections(session):
    _seed_tenant(session, "sbu_demo")
    from app.models.models import EntityLink
    session.add(EntityLink(
        from_type="section", from_id="CSE-214-01", rel="taught_by",
        to_type="person", to_id="faculty_jordan",
    ))
    session.add(EntityLink(
        from_type="section", from_id="CSE-214-01", rel="meets_in",
        to_type="room", to_id="JAV-LH1",
    ))
    session.commit()
    from app.core.tenancy import ActorContext as AC
    ctx = viz_service.load_day(session, at="12:20")
    data = viz_service.faculty_overview(
        ctx, AC("faculty_jordan", "faculty", "sbu_demo"),
    )
    assert [s["code"] for s in data["sections"]] == ["CSE 214"]
    assert data["sections"][0]["room"] == "JAV LH1"
    assert data["sections"][0]["enrolled"] == 78


def test_personal_what_changed_synthesizes_canonical_events(session):
    _seed_tenant(session, "sbu_demo")
    from app.services.campus.scenario import load_day_scenario
    from app.core.clock import set_current_tenant, set_tenant_virtual_now
    from app.services.campus.ask_personal import answer_personal

    scenario = load_day_scenario(session)
    tz = pytz.timezone("America/New_York")
    noon = tz.localize(datetime(2026, 12, 1, 12, 20))
    set_current_tenant("sbu_demo")
    set_tenant_virtual_now("sbu_demo", noon)
    try:
        run_day_steps(session, scenario, _ANCHOR, tz, noon)
        answer = answer_personal(session, "What changed today?", noon)
        assert answer is not None and answer.coverage == "supported"
        assert "CSE 214 moved to JAV LH1" in answer.answer
        assert "MAT 203 moved to CS LH2" in answer.answer
        assert "Career Fair" in answer.answer
        assert "Wi-Fi degraded" in answer.answer
    finally:
        set_current_tenant(None)
        set_tenant_virtual_now("sbu_demo", None)


def test_advance_backwards_rebuilds_the_day(session):
    """Moving the clock back must clear later inbox/work-item/event records."""
    _seed_tenant(session, "sbu_demo")
    from app.api.v1.sim import start_scenario, advance_scenario
    from app.schemas.schemas import SimStartRequest, SimAdvanceRequest
    from app.models.models import CanonicalEvent, Notification, WorkItem

    actor = ActorContext("student_alex", "student", "sbu_demo")
    start_scenario(SimStartRequest(scenario_id="connected_campus_day"), session, actor)
    advance_scenario(SimAdvanceRequest(to="20:00"), session, actor)
    assert viz_service.flow(viz_service.load_day(session, at="20:00"))["counts"]["processed"] == 14

    advance_scenario(SimAdvanceRequest(to="10:05"), session, actor)
    flow = viz_service.flow(viz_service.load_day(session, at="10:05"))["counts"]
    assert flow == {"processed": 7, "decision": 1, "handled": 5, "filtered": 1}

    # No record may sit after the rewound clock.
    latest_event = session.query(CanonicalEvent).order_by(CanonicalEvent.occurred_at.desc()).first()
    cutoff = datetime(2026, 12, 1, 15, 5)  # 10:05 EST in naive UTC
    assert latest_event is not None and latest_event.occurred_at <= cutoff
    latest_notification = session.query(Notification).order_by(Notification.created_at.desc()).first()
    assert latest_notification is not None and latest_notification.created_at <= cutoff
    assert session.query(WorkItem).count() == 2


def test_next_signal_jumps_to_next_timeline_step(session):
    _seed_tenant(session, "sbu_demo")
    from fastapi import HTTPException
    from app.api.v1.sim import start_scenario, advance_scenario
    from app.schemas.schemas import SimStartRequest, SimAdvanceRequest

    actor = ActorContext("student_alex", "student", "sbu_demo")
    start_scenario(SimStartRequest(scenario_id="connected_campus_day"), session, actor)
    advance_scenario(SimAdvanceRequest(to="12:20"), session, actor)

    state = advance_scenario(SimAdvanceRequest(to_next_signal=True), session, actor)
    assert state.virtual_now == datetime(2026, 12, 1, 17, 35, tzinfo=timezone.utc)
    flow = viz_service.flow(viz_service.load_day(session, at="12:35"))["counts"]
    assert flow == {"processed": 12, "decision": 2, "handled": 9, "filtered": 1}

    # At the end of the day there is no next step: say so instead of nudging
    # the clock by one minute.
    advance_scenario(SimAdvanceRequest(to="20:00"), session, actor)
    with pytest.raises(HTTPException) as exc:
        advance_scenario(SimAdvanceRequest(to_next_signal=True), session, actor)
    assert exc.value.status_code == 400
    assert exc.value.detail["reason_code"] == "NO_MORE_EVENTS"
