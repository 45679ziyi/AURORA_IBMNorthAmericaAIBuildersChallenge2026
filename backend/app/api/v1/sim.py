"""
Scenario runner API — demo clock, scenario seeding, signal application.

Mounted via router.py as:
  api_router.include_router(router,        prefix="/sim",   tags=["sim"])
  api_router.include_router(feeds_router,  prefix="",       tags=["sim"])

Routes:
  GET  /sim/state         → SimStateResponse
  POST /sim/start         → SimStateResponse
  POST /sim/advance       → SimStateResponse
  POST /sim/reset         → SimStateResponse
  POST /sim/stop          → {"mode": "real"}
  GET  /signals           → list[SignalResponse]
  GET  /feeds/status      → list[FeedStatusResponse]
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import pytz
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.clock import get_now, set_virtual_now, set_tenant_virtual_now
from app.db.session import get_db
from app.models.models import Signal, SimState
from app.schemas.schemas import (
    FeedStatusResponse,
    SimAdvanceRequest,
    SimStartRequest,
    SimStateResponse,
    SignalResponse,
)
from app.core.tenancy import ActorContext, resolve_actor
from app.services.campus.scenario import (
    get_anchor_date,
    get_or_create_sim_state,
    resolve_scenario,
    seed_scenario,
    tenant_timezone,
)
from app.services.campus.signals import (
    FixtureFeed,
    apply_signal,
    build_world_snapshot,
    compute_relevance,
    get_feed_statuses,
)

router = APIRouter()       # mounted at /sim
feeds_router = APIRouter() # mounted at / (for /signals, /feeds/status)

_CAMPUS_TZ = pytz.timezone("America/New_York")


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _ensure_utc(dt: datetime | None) -> datetime | None:
    """Attach UTC tzinfo to a naive datetime returned from SQLite."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _state_to_response(state: SimState, db=None) -> SimStateResponse:
    try:
        applied = json.loads(state.applied_signal_ids)
    except (json.JSONDecodeError, TypeError):
        applied = []
    dm = getattr(state, "director_mode", "off") or "off"
    director_mode = dm if dm in ("off", "autopilot") else "off"
    active_persona = getattr(state, "active_persona", None)
    # Compute pending step IDs (in scenario, not yet executed)
    pending: list[str] = []
    timeline_known = False
    if state.mode == "scenario" and state.scenario_id:
        try:
            if db is not None:
                from app.services.campus.scenario import resolve_scenario
                sc = resolve_scenario(db, state.scenario_id)
                timeline = ((sc.get("config") or {}).get("scenario") or {}).get("timeline") or []
            else:
                from app.services.campus.scenario import load_scenario as _ls
                sc = _ls(state.scenario_id)
                timeline = sc.get("timeline", [])
            timeline_known = bool(timeline)
            try:
                executed = set(json.loads(getattr(state, "executed_step_ids", "[]") or "[]"))
            except Exception:
                executed = set()
            pending = [
                s["id"] for s in timeline
                if s.get("id") and s["id"] not in executed
            ]
        except Exception:
            pass
    return SimStateResponse(
        mode=state.mode,
        scenario_id=state.scenario_id,
        anchor_date=state.anchor_date,
        virtual_now=_ensure_utc(state.virtual_now),
        applied_signal_ids=applied,
        director_mode=director_mode,
        active_persona=active_persona,
        pending_step_ids=pending,
        day_complete=bool(state.mode == "scenario" and timeline_known and not pending),
    )


def _hhmm_to_utc(anchor: date, hhmm: str, tz=None) -> datetime:
    h, m = map(int, hhmm.split(":"))
    zone = tz or _CAMPUS_TZ
    local_dt = zone.localize(
        datetime(anchor.year, anchor.month, anchor.day, h, m)
    )
    return local_dt.astimezone(timezone.utc)


def _seed_and_apply_up_to(
    db: Session,
    scenario: dict,
    anchor: date,
    state: SimState,
    up_to_utc: datetime,
) -> None:
    """Apply all unapplied signals whose at_utc <= up_to_utc in order."""
    persona = scenario.get("persona", {})
    world = build_world_snapshot(db, scenario)

    feed = FixtureFeed(scenario, anchor)
    # Poll the entire day's signals up to up_to_utc
    day_start = _hhmm_to_utc(anchor, "00:00")
    new_signals = feed.poll(day_start, up_to_utc + timedelta(seconds=1))

    # Persist new signals (skip already-persisted ones)
    # Store at_utc as naive UTC for SQLite compatibility
    existing_ids = {s.id for s in db.query(Signal).all()}
    for sig in new_signals:
        if sig.id not in existing_ids:
            rel, reason = compute_relevance(sig, persona, world)
            sig.relevance = rel
            sig.relevance_reason = reason if reason else None
            # Store naive UTC in SQLite
            if sig.at_utc is not None and sig.at_utc.tzinfo is not None:
                sig.at_utc = sig.at_utc.replace(tzinfo=None)
            db.add(sig)
    db.commit()

    # Apply unapplied signals in chronological order
    # Compare using naive UTC (strip tzinfo from up_to_utc for SQL comparison)
    up_to_naive = up_to_utc.replace(tzinfo=None) if up_to_utc.tzinfo else up_to_utc
    try:
        applied_ids = set(json.loads(state.applied_signal_ids))
    except (json.JSONDecodeError, TypeError):
        applied_ids = set()

    pending = (
        db.query(Signal)
        .filter(Signal.at_utc <= up_to_naive)
        .order_by(Signal.at_utc)
        .all()
    )
    for sig in pending:
        if sig.id not in applied_ids:
            # Restore tzinfo for apply_signal logic that may need it
            if sig.at_utc is not None and sig.at_utc.tzinfo is None:
                sig.at_utc = sig.at_utc.replace(tzinfo=timezone.utc)
            apply_signal(db, sig, scenario, anchor, state)
            applied_ids.add(sig.id)

    db.commit()


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/state", response_model=SimStateResponse)
def get_sim_state(
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """Return current simulator state and restore this tenant's clock."""
    state = get_or_create_sim_state(db)
    if state.mode == "scenario" and state.virtual_now is not None:
        set_tenant_virtual_now(actor.tenant_id, state.virtual_now)
    return _state_to_response(state, db)


@router.post("/start", response_model=SimStateResponse)
def start_scenario(
    body: SimStartRequest,
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """
    Load scenario, seed data, set virtual clock to 07:00 campus time,
    and apply all signals up to 07:30 (the scenario start time).
    """
    scenario = resolve_scenario(db, body.scenario_id)
    now = get_now()
    tz = tenant_timezone(db)
    anchor = get_anchor_date(scenario, now, tz)

    # Clear any engine-produced records from a previous run, then seed.
    if scenario.get("id") == "connected_campus_day":
        from app.services.campus.day_runner import reset_day_records
        reset_day_records(db)
    seed_scenario(db, scenario, anchor, tz)

    # Set virtual clock to 07:00 campus time
    virtual_start = _hhmm_to_utc(anchor, "07:00", tz)
    set_virtual_now(virtual_start)
    set_tenant_virtual_now(actor.tenant_id, virtual_start)

    # Persist state
    state = get_or_create_sim_state(db)
    state.mode = "scenario"
    state.scenario_id = body.scenario_id
    state.anchor_date = anchor.isoformat()
    state.virtual_now = virtual_start
    state.applied_signal_ids = "[]"
    state.executed_step_ids = "[]"
    db.commit()

    # Apply signals up to scenario start time (07:30)
    scenario_start_utc = _hhmm_to_utc(
        anchor, scenario.get("day", {}).get("start", "07:30"), tz
    )
    _seed_and_apply_up_to(db, scenario, anchor, state, scenario_start_utc)

    # Execute the pack timeline through the real workflows up to the start time.
    _run_day(db, scenario, anchor, tz, scenario_start_utc)

    # Run evaluate after seeding
    _run_evaluate(db)

    db.refresh(state)
    return _state_to_response(state, db)


@router.post("/advance", response_model=SimStateResponse)
def advance_scenario(
    body: SimAdvanceRequest,
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """
    Advance virtual clock by minutes, to an HH:MM time, or to just after
    the next unapplied signal.
    """
    state = get_or_create_sim_state(db)
    if state.mode != "scenario" or state.scenario_id is None:
        raise HTTPException(status_code=400, detail="No scenario is running. Call /sim/start first.")

    scenario = resolve_scenario(db, state.scenario_id)
    anchor = date.fromisoformat(state.anchor_date)
    tz = tenant_timezone(db)

    current_utc: datetime = _ensure_utc(state.virtual_now) or get_now()

    # Naive UTC for DB comparisons (SQLite stores naive datetimes)
    current_naive = current_utc.replace(tzinfo=None) if current_utc.tzinfo else current_utc

    if body.to_next_signal:
        # Connected Campus Day has timeline steps, not legacy feed signals:
        # jump to the next step so the button produces a visible change.
        from app.services.campus.day_runner import next_step_utc
        step_at = next_step_utc(scenario, anchor, tz, current_utc)
        if step_at is not None:
            new_utc = step_at
        else:
            new_utc = None

        # Find the next unapplied signal after current time
        next_sig = None if new_utc is not None else (
            db.query(Signal)
            .filter(Signal.at_utc > current_naive)
            .order_by(Signal.at_utc)
            .first()
        )
        # Also check fixture for signals not yet persisted
        if new_utc is None and next_sig is None:
            feed = FixtureFeed(scenario, anchor)
            day_end = _hhmm_to_utc(anchor, "23:59", tz)
            all_sigs = feed.poll(current_utc + timedelta(seconds=1), day_end + timedelta(seconds=60))
            if all_sigs:
                all_sigs.sort(key=lambda s: s.at_utc)
                new_utc = all_sigs[0].at_utc + timedelta(seconds=1)
            elif scenario.get("id") == "connected_campus_day":
                raise HTTPException(status_code=400, detail={
                    "reason_code": "NO_MORE_EVENTS",
                    "message": "No more events today. Reset the day to replay it.",
                })
            else:
                new_utc = current_utc + timedelta(minutes=1)
        elif new_utc is None:
            # Restore UTC-aware from naive DB value
            sig_at = next_sig.at_utc.replace(tzinfo=timezone.utc) if next_sig.at_utc.tzinfo is None else next_sig.at_utc
            new_utc = sig_at + timedelta(seconds=1)

    elif body.to is not None:
        new_utc = _hhmm_to_utc(anchor, body.to, tz)

    elif body.minutes is not None:
        new_utc = current_utc + timedelta(minutes=body.minutes)

    else:
        raise HTTPException(status_code=400, detail="Provide 'minutes', 'to', or 'to_next_signal=true'.")

    # Ensure new_utc is timezone-aware for the clock
    if new_utc.tzinfo is None:
        new_utc = new_utc.replace(tzinfo=timezone.utc)

    # Moving the clock backwards must rebuild the day, not just change the
    # readout: otherwise inbox/work items keep events from the later time.
    if new_utc < current_utc:
        from app.services.campus.day_runner import reset_day_records

        seed_scenario(db, scenario, anchor, tz)
        reset_day_records(db)
        state.applied_signal_ids = "[]"
        state.executed_step_ids = "[]"
        db.commit()

    # Advance virtual clock (legacy global + this tenant's own clock)
    set_virtual_now(new_utc)
    set_tenant_virtual_now(actor.tenant_id, new_utc)
    state.virtual_now = new_utc
    db.commit()

    # Apply signals in range (current, new_utc]
    _seed_and_apply_up_to(db, scenario, anchor, state, new_utc)

    # Execute the pack timeline through the real workflows up to new_utc.
    _run_day(db, scenario, anchor, tz, new_utc)

    # U3 Director: run autopilot steps if enabled
    director_mode = getattr(state, "director_mode", "off") or "off"
    if director_mode == "autopilot":
        _run_autopilot_steps(db, state, scenario, anchor, new_utc)

    # M2 planning engine evaluation
    _run_evaluate(db)

    db.refresh(state)
    return _state_to_response(state, db)


# ─── Director endpoints ────────────────────────────────────────────────────────

@router.post("/director", response_model=SimStateResponse)
def set_director(body: dict, db: Session = Depends(get_db)):
    """Set director mode: autopilot | off."""
    mode = body.get("mode", "off")
    if mode not in ("autopilot", "off"):
        raise HTTPException(status_code=400, detail="mode must be 'autopilot' or 'off'.")
    state = get_or_create_sim_state(db)
    state.director_mode = mode
    db.commit()
    db.refresh(state)
    return _state_to_response(state, db)


@router.post("/take-over", response_model=SimStateResponse)
def take_over(body: dict, db: Session = Depends(get_db)):
    """Human takes over from autopilot for a specific persona."""
    from app.core.tenancy import KNOWN_PERSONAS
    persona = body.get("persona")
    if not persona:
        raise HTTPException(status_code=400, detail="'persona' is required.")
    if persona not in KNOWN_PERSONAS:
        raise HTTPException(status_code=400, detail=f"Unknown persona '{persona}'.")
    state = get_or_create_sim_state(db)
    state.active_persona = persona
    # Switch off autopilot since human is taking over
    state.director_mode = "off"
    db.commit()
    db.refresh(state)
    return _state_to_response(state, db)


@router.post("/reset", response_model=SimStateResponse)
def reset_sim(
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """Reset scenario data to initial state and rewind clock to 07:00."""
    state = get_or_create_sim_state(db)
    if state.mode != "scenario" or state.scenario_id is None:
        raise HTTPException(status_code=400, detail="No scenario is running.")

    scenario = resolve_scenario(db, state.scenario_id)
    anchor = date.fromisoformat(state.anchor_date)
    tz = tenant_timezone(db)

    seed_scenario(db, scenario, anchor, tz)

    virtual_start = _hhmm_to_utc(anchor, "07:00", tz)
    set_virtual_now(virtual_start)
    set_tenant_virtual_now(actor.tenant_id, virtual_start)
    state.virtual_now = virtual_start
    state.applied_signal_ids = "[]"
    state.executed_step_ids = "[]"
    db.commit()

    # Rebuild the engine-produced records for the fresh day.
    from app.services.campus.day_runner import reset_day_records, run_day_steps
    reset_day_records(db)
    run_day_steps(db, scenario, anchor, tz, virtual_start)

    _run_evaluate(db)

    db.refresh(state)
    return _state_to_response(state, db)


@router.post("/stop")
def stop_scenario(
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """Return to real mode and clear this tenant's virtual clock."""
    set_virtual_now(None)
    set_tenant_virtual_now(actor.tenant_id, None)
    state = get_or_create_sim_state(db)
    state.mode = "real"
    state.scenario_id = None
    state.anchor_date = None
    state.virtual_now = None
    state.applied_signal_ids = "[]"
    db.commit()
    return {"mode": "real"}


@feeds_router.get("/signals", response_model=list[SignalResponse])
def list_signals(
    feed: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    relevance: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """List signals, optionally filtered by feed, kind, or relevance."""
    q = db.query(Signal)
    if feed:
        q = q.filter(Signal.feed == feed)
    if kind:
        q = q.filter(Signal.kind == kind)
    if relevance:
        q = q.filter(Signal.relevance == relevance)
    signals = q.order_by(Signal.at_utc).all()

    result = []
    for sig in signals:
        try:
            payload_dict = json.loads(sig.payload) if sig.payload else {}
        except (json.JSONDecodeError, TypeError):
            payload_dict = {}
        result.append(
            SignalResponse(
                id=sig.id,
                feed=sig.feed,
                kind=sig.kind,
                at_utc=_ensure_utc(sig.at_utc),
                summary=sig.summary,
                payload=payload_dict,
                relevance=sig.relevance,
                relevance_reason=sig.relevance_reason,
                data_origin=sig.data_origin,
            )
        )
    return result


@feeds_router.get("/feeds/status", response_model=list[FeedStatusResponse])
def feeds_status(db: Session = Depends(get_db)):
    """Return per-feed signal statistics."""
    statuses = get_feed_statuses(db)
    return [
        FeedStatusResponse(
            feed=s["feed"],
            last_signal_at=_ensure_utc(s["last_signal_at"]),
            signals_seen=s["signals_seen"],
            signals_filtered=s["signals_filtered"],
        )
        for s in statuses
    ]


# ─── Evaluate ─────────────────────────────────────────────────────────────────

def _run_day(db: Session, scenario: dict, anchor: date, tz, up_to_utc: datetime) -> None:
    """Execute the tenant pack's Connected Campus Day timeline (no-op for legacy)."""
    if scenario.get("id") != "connected_campus_day":
        return
    from app.services.campus.day_runner import run_day_steps
    try:
        run_day_steps(db, scenario, anchor, tz, up_to_utc)
    except Exception:
        # Never let a demo side effect break the clock endpoint.
        import logging
        logging.getLogger(__name__).exception("day runner failed")


def _run_evaluate(db: Session) -> None:
    """Run the M2 planning engine evaluate()."""
    from app.services.campus.engine import evaluate
    evaluate(db, get_now())


# ─── Autopilot ────────────────────────────────────────────────────────────────

def _run_autopilot_steps(
    db: Session,
    state: "SimState",
    scenario: dict,
    anchor: "date",
    up_to_utc: "datetime",
) -> None:
    """Execute scenario timeline steps marked autopilot=true up to up_to_utc.

    Steps are identified by their 'id' in the scenario timeline.
    If a human has already executed a step (it's in executed_step_ids), skip it.
    Actor mode is set to 'autopilot' in the audit record.
    """
    import json as _json
    from app.core.tenancy import ActorContext

    try:
        executed_ids: set = set(_json.loads(state.executed_step_ids or "[]"))
    except (ValueError, TypeError):
        executed_ids = set()

    timeline = scenario.get("timeline", [])
    up_to_naive = up_to_utc.replace(tzinfo=None) if up_to_utc.tzinfo else up_to_utc

    for step in timeline:
        if not step.get("autopilot"):
            continue
        step_id = step.get("id", "")
        if step_id in executed_ids:
            continue

        # Check if this step's time is within range
        step_at_str = step.get("at", "")
        if step_at_str:
            try:
                step_utc = _hhmm_to_utc(anchor, step_at_str)
                step_naive = step_utc.replace(tzinfo=None)
                if step_naive > up_to_naive:
                    continue
            except (ValueError, KeyError):
                continue

        # Determine actor for this autopilot step
        actor_id = step.get("actor", state.active_persona or "facilities_morgan")
        from app.core.tenancy import KNOWN_PERSONAS
        role = KNOWN_PERSONAS.get(actor_id, "facilities")
        autopilot_actor = ActorContext(actor_id=actor_id, role=role)

        # Execute step action
        action = step.get("action")
        if action:
            _execute_autopilot_action(db, step, autopilot_actor)

        executed_ids.add(step_id)

    state.executed_step_ids = _json.dumps(sorted(executed_ids))
    db.commit()


def _execute_autopilot_action(
    db: Session,
    step: dict,
    actor: object,
) -> None:
    """Execute a single autopilot step action via the same service paths as human."""
    from app.services.workflows.engine import engine as wf_engine, TransitionRequest
    from app.models.models import WorkItem

    action_type = step.get("action", {}).get("type") if isinstance(step.get("action"), dict) else step.get("action")

    if action_type == "workflow_transition":
        work_item_ref = step.get("action", {}).get("work_item_ref")
        action_name = step.get("action", {}).get("transition")
        payload = step.get("action", {}).get("payload", {})

        if work_item_ref and action_name:
            # Find work item by canonical_event_id or direct ID
            wi = db.query(WorkItem).filter(
                (WorkItem.id == work_item_ref) |
                (WorkItem.canonical_event_id == work_item_ref)
            ).first()
            if wi is not None:
                req = TransitionRequest(
                    action=action_name,
                    payload=payload,
                    actor_mode="autopilot",
                )
                try:
                    wf_engine.advance(db, wi, req, actor)
                    db.commit()
                except Exception:
                    # Autopilot steps never crash the advance endpoint
                    db.rollback()


# ─── U5-7: Director endpoints ─────────────────────────────────────────────────

from pydantic import BaseModel as _BaseModel
from app.core.tenancy import KNOWN_PERSONAS as _KNOWN_PERSONAS

_VALID_DIRECTOR_MODES = {"off", "autopilot"}


class DirectorBody(_BaseModel):
    mode: str = "autopilot"


class TakeOverBody(_BaseModel):
    persona: str = "facilities_morgan"


@router.post("/director", response_model=SimStateResponse)
def set_director_mode(body: DirectorBody, db: Session = Depends(get_db)):
    """Enable or disable autopilot (director mode)."""
    if body.mode not in _VALID_DIRECTOR_MODES:
        raise HTTPException(status_code=400, detail=f"mode must be one of {sorted(_VALID_DIRECTOR_MODES)}")
    state = get_or_create_sim_state(db)
    state.director_mode = body.mode
    db.commit()
    db.refresh(state)
    return _state_to_response(state, db)


@router.post("/take-over", response_model=SimStateResponse)
def take_over(body: TakeOverBody, db: Session = Depends(get_db)):
    """Switch active persona for hands-on decision taking."""
    if body.persona not in _KNOWN_PERSONAS:
        raise HTTPException(status_code=400, detail=f"Unknown persona '{body.persona}'")
    state = get_or_create_sim_state(db)
    state.active_persona = body.persona
    state.director_mode = "off"
    db.commit()
    db.refresh(state)
    return _state_to_response(state, db)
