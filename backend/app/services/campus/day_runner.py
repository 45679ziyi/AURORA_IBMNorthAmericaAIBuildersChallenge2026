"""Connected Campus Day runner.

Executes a tenant pack's role-spanning timeline through the *real* services:
canonical event ingestion, workflow transitions, entity-graph room updates and
the notification table.  It exists so the demo's cross-role content is produced
by the engine instead of being pre-written by a seed script.

The runner is incremental and idempotent: ``run_day_steps`` is called after the
virtual clock advances and applies each timeline step at most once.  Every step
is also safe to re-run because canonical events, work items and notifications
are looked up by stable keys before insert.

All data is synthetic.  No send action exists anywhere in this module.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.core.tenancy import ActorContext, KNOWN_PERSONAS
from app.models.models import (
    CalendarEvent,
    CampusEvent,
    CanonicalEvent,
    EntityLink,
    Notification,
    Person,
    WorkItem,
)
from app.services.campus.scenario import get_or_create_sim_state
from app.services.workflows.engine import TransitionRequest, engine as wf_engine

_log = logging.getLogger(__name__)


# ── Small helpers ─────────────────────────────────────────────────────────────

def _minutes(hhmm: str) -> int:
    try:
        h, m = hhmm.split(":")
        return int(h) * 60 + int(m)
    except (ValueError, AttributeError):
        return 0


def _local_to_utc(anchor: date, hhmm: str, tz) -> datetime:
    h, m = map(int, hhmm.split(":"))
    local = tz.localize(datetime(anchor.year, anchor.month, anchor.day, h, m))
    return local.astimezone(timezone.utc)


def _naive(dt: datetime) -> datetime:
    return dt.replace(tzinfo=None) if dt.tzinfo else dt


def _actor(persona: str) -> ActorContext:
    return ActorContext(actor_id=persona, role=KNOWN_PERSONAS.get(persona, "facilities"))


def _ikey(tenant: str, etype: str, source: str) -> str:
    return hashlib.sha256(f"{tenant}:{etype}:{source}".encode()).hexdigest()


# ── Record helpers ────────────────────────────────────────────────────────────

def ensure_event(
    db: Session,
    tenant_id: str,
    etype: str,
    source_record_id: str,
    occurred_at: datetime,
    *,
    severity: str = "medium",
    source_feed: Optional[str] = None,
    entity_refs: Optional[list[dict]] = None,
    payload: Optional[dict] = None,
    classification: str = "institutional",
) -> CanonicalEvent:
    key = _ikey(tenant_id, etype, source_record_id)
    ev = db.query(CanonicalEvent).filter(CanonicalEvent.idempotency_key == key).first()
    if ev is not None:
        return ev
    ev = CanonicalEvent(
        tenant_id=tenant_id,
        type=etype,
        status="open",
        severity=severity,
        source_feed=source_feed,
        source_record_id=source_record_id,
        occurred_at=_naive(occurred_at),
        received_at=_naive(occurred_at),
        entity_refs_json=json.dumps(entity_refs or []),
        payload_json=json.dumps(payload or {}),
        classification=classification,
        data_origin="synthetic",
        idempotency_key=key,
        last_actor="system",
        last_actor_mode="autopilot",
    )
    db.add(ev)
    db.flush()
    return ev


def ensure_work_item(
    db: Session,
    event: CanonicalEvent,
    workflow_type: str,
    status: str,
    owner: Optional[str],
    payload: Optional[dict] = None,
) -> Optional[WorkItem]:
    wi = (
        db.query(WorkItem)
        .filter(WorkItem.canonical_event_id == event.id,
                WorkItem.workflow_type == workflow_type)
        .first()
    )
    if wi is not None:
        return wi
    wi = WorkItem(
        canonical_event_id=event.id,
        workflow_type=workflow_type,
        status=status,
        version=1,
        owner_person_id=owner,
        tenant_id=event.tenant_id,
        payload_json=json.dumps(payload or {}),
    )
    db.add(wi)
    db.flush()
    return wi


def transition(db: Session, wi: Optional[WorkItem], action: str, persona: str,
               payload: Optional[dict] = None, rationale: Optional[str] = None) -> bool:
    if wi is None:
        return False
    try:
        wf_engine.advance(
            db, wi,
            TransitionRequest(action=action, payload=payload or {},
                             rationale=rationale, actor_mode="autopilot"),
            _actor(persona),
        )
        db.flush()
        return True
    except Exception as exc:  # a demo step must never take the sim endpoint down
        _log.warning("day_runner transition %s failed for %s: %s", action, wi.id, exc)
        return False


def ensure_notification(
    db: Session,
    tenant_id: str,
    event: Optional[CanonicalEvent],
    person_id: str,
    kind: str,
    title: str,
    body: str,
    *,
    why: Optional[list[dict]] = None,
    requires_ack: bool = False,
    created_at: Optional[datetime] = None,
) -> None:
    if db.get(Person, person_id) is None:
        return
    key = f"{tenant_id}:{event.id if event else kind}:{person_id}:{kind}"
    exists = db.query(Notification).filter(Notification.idempotency_key == key).first()
    if exists is not None:
        return
    db.add(Notification(
        canonical_event_id=event.id if event else None,
        recipient_person_id=person_id,
        kind=kind,
        title=title,
        body=body,
        why_json=json.dumps(why or []),
        state="unread",
        requires_ack=requires_ack,
        data_origin="synthetic",
        idempotency_key=key,
        created_at=_naive(created_at) if created_at else datetime.utcnow(),
    ))


def _audience(scenario: dict, event_key: str) -> dict:
    return ((scenario.get("expected") or {}).get("audiences") or {}).get(event_key, {})


def _pack_config(scenario: dict) -> tuple[dict, dict, dict]:
    cfg = scenario.get("config") or {}
    return cfg.get("scenario") or {}, cfg, scenario


def _section_roster(scenario: dict, section_key: str) -> list[str]:
    pack = (scenario.get("config") or {}).get("scenario") or {}
    sec_map = pack.get("sections") or {}
    sec_id = sec_map.get(section_key)
    # The roster itself lives on the pack section; resolve via the adapter's
    # copied scenario (rooms/commitments) is not enough, so the caller passes
    # the expected audience instead.  Kept as a small helper for fallbacks.
    return [sec_id] if sec_id else []


def _update_section_room(db: Session, section_id: str, room_id: str,
                         room_name: str, start: str, end: str) -> None:
    links = (
        db.query(EntityLink)
        .filter(EntityLink.from_type == "section",
                EntityLink.from_id == section_id,
                EntityLink.rel == "meets_in")
        .all()
    )
    for link in links:
        try:
            meta = json.loads(link.meta_json or "{}")
        except (json.JSONDecodeError, TypeError):
            meta = {}
        meta.update({"start": start, "end": end, "section_id": section_id})
        link.to_id = room_id
        link.meta_json = json.dumps(meta)


def _update_calendar_ip(db: Session, source_ref: str, room_name: str) -> None:
    # The tenant DB holds one demo student; source_reference is unique per day.
    ev = (
        db.query(CalendarEvent)
        .filter(CalendarEvent.source_reference == source_ref)
        .first()
    )
    if ev is not None:
        ev.location_text = room_name


# ── Step handlers ─────────────────────────────────────────────────────────────

class _Ctx:
    def __init__(self, db: Session, scenario: dict, anchor: date, tz, now: datetime):
        self.db = db
        self.scenario = scenario
        self.anchor = anchor
        self.tz = tz
        self.now = now
        self.pack, self.cfg, self._ = _pack_config(scenario)
        from app.models.models import TenantConfig
        cfg = db.query(TenantConfig).first()
        self.tenant_id = cfg.tenant_id if cfg else "sbu_demo"
        self.rooms = {r["id"]: r for r in (scenario.get("rooms") or [])}
        self.section_ids = self.pack.get("sections") or {}

    def room_id(self, room_key: str) -> str:
        return (self.pack.get("rooms") or {}).get(room_key, room_key)

    def room_name(self, room_key: str) -> str:
        rid = self.room_id(room_key)
        return (self.rooms.get(rid) or {}).get("name", rid)

    def section_id(self, section_key: str) -> str:
        return (self.section_ids or {}).get(section_key, section_key)

    def notify(self, event: Optional[CanonicalEvent], people: list[str], kind: str,
               title: str, body: str, why: list[dict], *, ack: bool = False) -> None:
        for pid in people:
            ensure_notification(self.db, self.tenant_id, event, pid, kind, title, body,
                                why=why, requires_ack=ack, created_at=self.now)


def _step_morning_sync(ctx: _Ctx, step: dict) -> None:
    # Calendar/tasks are seeded by seed_scenario; nothing else to create.
    return


def _step_course_draft(ctx: _Ctx, step: dict) -> None:
    sec = ctx.section_id("s1")
    ev = ensure_event(ctx.db, ctx.tenant_id, "course_update", step["id"], ctx.now,
                      source_feed="Brightspace",
                      entity_refs=[{"type": "section", "id": sec}],
                      payload={"text": (step.get("payload") or {}).get("text", "")})
    ensure_work_item(ctx.db, ev, "course_update", "drafted", "faculty_jordan",
                     payload={"section_id": sec})
    why = [{"rel": "teaches", "entity_type": "section", "entity_id": sec,
            "text": "Jordan teaches this section"}]
    ctx.notify(ev, ["faculty_jordan"], "course_update", "Draft ready to review",
               "Assignment 3 due Thursday at 17:00.", why)


def _step_course_approved(ctx: _Ctx, step: dict) -> None:
    ev = ensure_event(ctx.db, ctx.tenant_id, "course_update", "e01", ctx.now,
                      source_feed="Brightspace")
    wi = ensure_work_item(ctx.db, ev, "course_update", "drafted", "faculty_jordan")
    transition(ctx.db, wi, "submit_for_preview", "faculty_jordan")
    transition(ctx.db, wi, "approve", "faculty_jordan",
               {"approval_note": "Published to the section"})
    transition(ctx.db, wi, "publish", "faculty_jordan")
    aud = _audience(ctx.scenario, "e01")
    why = [{"rel": "enrolled_in", "entity_type": "section", "entity_id": ctx.section_id("s1"),
            "text": "You are enrolled in this section"}]
    ctx.notify(ev, aud.get("students") or [], "course_update",
               "CSE 214: Assignment 3 due Thursday",
               "Due Thursday at 17:00. Late work loses 10% per day.", why)


def _step_room_change_posted(ctx: _Ctx, step: dict) -> None:
    # The section moved from its original room to room_b before the class met.
    sec = ctx.section_id("s1")
    to_room = ctx.room_id("room_b")
    to_name = ctx.room_name("room_b")
    ensure_event(ctx.db, ctx.tenant_id, "section_update", step["id"], ctx.now,
                 source_feed="SOLAR",
                 entity_refs=[{"type": "section", "id": sec},
                              {"type": "room", "id": to_room}],
                 payload={"to": to_room, "reason": "Projector replacement"})
    _update_section_room(ctx.db, sec, to_room, to_name, "10:00", "11:20")
    _update_calendar_ip(ctx.db, "c-s1", to_name)
    aud = _audience(ctx.scenario, "e01")
    ctx.notify(None, aud.get("students") or [], "room_change",
               "Your class moved to " + ctx.room_name("room_b"), "Same time, new room.", [])


def _step_incident(ctx: _Ctx, step: dict) -> None:
    payload = step.get("payload") or {}
    room = ctx.room_id("room_b")
    bld = (ctx.rooms.get(room) or {}).get("building_id", "JAV")
    ev = ensure_event(ctx.db, ctx.tenant_id, "incident.hvac_fault", step["id"], ctx.now,
                      severity="high", source_feed="Building Ops",
                      entity_refs=[{"type": "room", "id": room},
                                   {"type": "building", "id": bld}],
                      payload=payload)
    ensure_work_item(ctx.db, ev, "incident_response", "reported", "facilities_morgan")
    aud = _audience(ctx.scenario, "e04")
    room_name = ctx.room_name("room_b")
    why = [{"rel": "meets_in", "entity_type": "room", "entity_id": room,
            "text": "Two sections meet in " + room_name}]
    ctx.notify(ev, aud.get("facilities") or [], "incident_status",
               "Cooling fault in " + room_name, "27.8 °C and rising. Two sections affected.", why)
    ctx.notify(ev, aud.get("faculty") or [], "incident_status",
               "Your room is affected", room_name + " cooling fault; impact is being assessed.", why)
    ctx.notify(ev, aud.get("students") or [], "incident_status",
               "Cooling fault in " + room_name,
               "Your class is affected. No action needed yet.", why, ack=True)
    ctx.notify(ev, aud.get("academic_ops") or [], "incident_status",
               "Incident needs approval path", "Facilities is proposing a room move.", why)


def _step_proposal(ctx: _Ctx, step: dict) -> None:
    sec = ctx.section_id("s2")
    to_room = ctx.room_id("room_c")
    ev = ensure_event(ctx.db, ctx.tenant_id, "room_change", step["id"], ctx.now,
                      source_feed="Facilities",
                      entity_refs=[{"type": "section", "id": sec},
                                   {"type": "room", "id": to_room}],
                      payload={"from": ctx.room_id("room_b"), "to": to_room})
    wi = ensure_work_item(ctx.db, ev, "room_reassignment", "proposed", "facilities_morgan",
                          payload={"new_room_id": to_room})
    transition(ctx.db, wi, "submit", "facilities_morgan",
               {"new_room_id": to_room, "reason": "Cooling fault in " + ctx.room_name("room_b")})
    aud = _audience(ctx.scenario, "e04")
    why = [{"rel": "proposed_by", "entity_type": "team", "entity_id": "team-facilities-1",
            "text": "Facilities proposes; Academic Operations approves"}]
    ctx.notify(ev, aud.get("academic_ops") or [], "room_change",
               "Approve room move for " + ctx.section_id("s2"),
               ctx.room_name("room_b") + " → " + ctx.room_name("room_c") + ". Capacity and equipment match.", why)


def _step_approved(ctx: _Ctx, step: dict) -> None:
    ev = ensure_event(ctx.db, ctx.tenant_id, "room_change", "e05", ctx.now)
    wi = ensure_work_item(ctx.db, ev, "room_reassignment", "awaiting_approval",
                          "facilities_morgan")
    transition(ctx.db, wi, "approve", "acadops_taylor",
               {"approval_note": "Capacity and equipment match; no conflict at this time"})
    transition(ctx.db, wi, "apply", "facilities_morgan")

    # Resolve the incident work item so the ops alert closes with its counts.
    inc = ensure_event(ctx.db, ctx.tenant_id, "incident.hvac_fault", "e04", ctx.now)
    inc_wi = ensure_work_item(ctx.db, inc, "incident_response", "reported", "facilities_morgan")
    transition(ctx.db, inc_wi, "start_triage", "facilities_morgan")
    transition(ctx.db, inc_wi, "assess_impact", "facilities_morgan",
               {"impact_summary": "2 sections, 168 students"})
    transition(ctx.db, inc_wi, "mitigate", "facilities_morgan",
               {"mitigation_action": "Section moved to " + ctx.room_name("room_c")})
    transition(ctx.db, inc_wi, "resolve", "facilities_morgan")
    inc.status = "resolved"

    _update_section_room(ctx.db, ctx.section_id("s2"), ctx.room_id("room_c"),
                         ctx.room_name("room_c"), "12:30", "13:50")
    _update_calendar_ip(ctx.db, "c-s2", ctx.room_name("room_c"))

    aud = _audience(ctx.scenario, "e04")
    why = [{"rel": "decided_by", "entity_type": "team", "entity_id": "team-acadops",
            "text": "Academic Operations approved the room reassignment"}]
    ctx.notify(ev, aud.get("facilities") or [], "room_change",
               "Room move approved", "The section is now in " + ctx.room_name("room_c") + ".", why)
    ctx.notify(ev, aud.get("faculty") or [], "room_change",
               "Room updated → " + ctx.room_name("room_c"), "Same time, new room.", why)
    ctx.notify(ev, aud.get("students") or [], "room_change",
               "Room updated → " + ctx.room_name("room_c"), "Same time, new room.", why, ack=True)


def _step_wifi(ctx: _Ctx, step: dict) -> None:
    payload = step.get("payload") or {}
    ev = ensure_event(ctx.db, ctx.tenant_id, "service_disruption", step["id"], ctx.now,
                      source_feed="IT Status",
                      entity_refs=[{"type": "service", "id": "svc-wifi"},
                                   {"type": "building", "id": "JAV"},
                                   {"type": "building", "id": "MEL"}],
                      payload=payload)
    ensure_work_item(ctx.db, ev, "service_disruption", "reported", "it_casey")
    aud = _audience(ctx.scenario, "e07")
    why = [{"rel": "covers", "entity_type": "service", "entity_id": "svc-wifi",
            "text": "Only the section in the Wi-Fi zone is notified"}]
    ctx.notify(ev, aud.get("it") or [], "service_disruption",
               "Wi-Fi degraded in JAV and MEL", "Access points in zone-1 are degraded.", why)
    ctx.notify(ev, aud.get("students") or [], "service_disruption",
               "Wi-Fi degraded near your class", "Stay on the wired network if you can.", why)
    ctx.notify(ev, aud.get("faculty") or [], "service_disruption",
               "Wi-Fi degraded in your building", "Teaching continues; IT is on it.", why)


def _step_student_report(ctx: _Ctx, step: dict) -> None:
    ev = (
        ctx.db.query(CanonicalEvent)
        .filter(CanonicalEvent.source_record_id == "e07")
        .first()
    )
    if ev is not None:
        ev.corroborations = (ev.corroborations or 0) + 1
        ev.last_actor = "student_alex"
        ev.last_actor_mode = "human"


def _step_wifi_mitigated(ctx: _Ctx, step: dict) -> None:
    ev = (
        ctx.db.query(CanonicalEvent)
        .filter(CanonicalEvent.source_record_id == "e07")
        .first()
    )
    if ev is None:
        return
    wi = ensure_work_item(ctx.db, ev, "service_disruption", "reported", "it_casey")
    transition(ctx.db, wi, "start_triage", "it_casey")
    transition(ctx.db, wi, "start_work", "it_casey", {"assigned_team": "campus network"})
    transition(ctx.db, wi, "mitigate", "it_casey", {"mitigation_action": "Access point restarted"})
    transition(ctx.db, wi, "resolve", "it_casey")
    ev.status = "resolved"
    aud = _audience(ctx.scenario, "e07")
    ctx.notify(ev, aud.get("students") or [], "service_disruption",
               "Wi-Fi restored", "The access point was restarted (simulated).", [])


def _step_event_change(ctx: _Ctx, step: dict) -> None:
    ev = ensure_event(ctx.db, ctx.tenant_id, "event_change", step["id"], ctx.now,
                      source_feed="Events",
                      entity_refs=[{"type": "campus_event", "id": "ev-fair"}],
                      payload=step.get("payload") or {})
    fair = ctx.db.query(CampusEvent).filter(CampusEvent.id == "ev-fair").first()
    if fair is not None:
        h, m = map(int, ((step.get("payload") or {}).get("to") or {}).get("start", "14:00").split(":"))
        local_start = ctx.tz.localize(datetime(ctx.anchor.year, ctx.anchor.month,
                                               ctx.anchor.day, h, m))
        fair.start_at_utc = local_start.astimezone(timezone.utc).replace(tzinfo=None)
        fair.end_at_utc = fair.start_at_utc.replace(hour=(h + 3) % 24)
    why = [{"rel": "saved", "entity_type": "campus_event", "entity_id": "ev-fair",
            "text": "You saved the Career Fair"}]
    ctx.notify(ev, ["student_alex", "student_blake", "student_casey"], "event_change",
               "Career Fair moved to today, 2–5 PM",
               "It now sits next to your CSE 316 class. AURORA will find the window.", why)


_HANDLERS = {
    "morning_sync": _step_morning_sync,
    "faculty_course_update_drafted": _step_course_draft,
    "faculty_course_update_approved": _step_course_approved,
    "room_change_posted": _step_room_change_posted,
    "facilities_incident_reported": _step_incident,
    "mitigation_proposed": _step_proposal,
    "mitigation_approved": _step_approved,
    "it_service_degraded": _step_wifi,
    "student_report_submitted": _step_student_report,
    "it_service_mitigated": _step_wifi_mitigated,
    "org_event_rescheduled": _step_event_change,
    "group_slot_available": _step_morning_sync,
    "day_end_review": _step_morning_sync,
}


# ── Entry point ───────────────────────────────────────────────────────────────

def next_step_utc(scenario: dict, anchor: date, tz, after: datetime):
    """Return the next Connected Campus Day step strictly after ``after``."""
    pack = (scenario.get("config") or {}).get("scenario") or {}
    timeline = pack.get("timeline") or []
    best = None
    for step in timeline:
        at = _local_to_utc(anchor, step.get("at", "00:00"), tz)
        if at > after and (best is None or at < best):
            best = at
    return best


def run_day_steps(db: Session, scenario: dict, anchor: date, tz, now: datetime) -> int:
    """Apply every timeline step whose time is <= ``now``. Returns step count."""
    pack = (scenario.get("config") or {}).get("scenario") or {}
    timeline = pack.get("timeline") or []
    if not timeline:
        return 0

    state = get_or_create_sim_state(db)
    try:
        executed: set[str] = set(json.loads(state.executed_step_ids or "[]"))
    except (json.JSONDecodeError, TypeError):
        executed = set()

    ctx = _Ctx(db, scenario, anchor, tz, now)
    applied = 0
    for step in sorted(timeline, key=lambda s: _minutes(s.get("at", "00:00"))):
        sid = step.get("id")
        if not sid or sid in executed:
            continue
        at = _local_to_utc(anchor, step.get("at", "00:00"), tz)
        if at > now:
            continue
        handler = _HANDLERS.get(step.get("kind", ""))
        previous_now = ctx.now
        # Events and notifications must carry the step's own time, not the
        # clock value at the end of a multi-hour advance.
        ctx.now = at
        try:
            if handler is not None:
                handler(ctx, step)
            db.commit()
            applied += 1
        except Exception as exc:
            db.rollback()
            _log.warning("day step %s (%s) failed: %s", sid, step.get("kind"), exc)
        finally:
            ctx.now = previous_now
        executed.add(sid)

    state.executed_step_ids = json.dumps(sorted(executed))
    db.commit()
    return applied


def reset_day_records(db: Session) -> None:
    """Remove engine-produced day records (used by /sim/reset)."""
    db.query(Notification).delete(synchronize_session=False)
    db.query(WorkItem).delete(synchronize_session=False)
    db.query(CanonicalEvent).delete(synchronize_session=False)
    db.commit()
