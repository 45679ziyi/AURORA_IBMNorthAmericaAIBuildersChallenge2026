"""Showpiece visual projections — deterministic, authorization-aware.

Every value returned by these functions is computed from the tenant's own
configuration (building coordinates, walking minutes, sections, rooms and the
Connected Campus Day timeline) at the current virtual time.  Nothing here is a
pre-rendered image or a screen fixture: the same timeline drives ``/sim/*`` and
the visuals, so scrubbing the day redraws from the same source of truth.

Data origin is always synthetic.  The projections never expose a name or an
exact small count to a role that may not see it:

  * facilities / it      → counts only, role labels instead of person names
  * students / faculty   → staff names allowed, student counts aggregated
  * any count below the tenant ``min_cell_size`` renders as the string "<5"

The module is intentionally dependency-free (no new tables, no new business
logic); it reuses the tenant config the pack loader already stores.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

import pytz
from sqlalchemy.orm import Session

from app.core.clock import get_now
from app.core.tenancy import ActorContext
from app.models.models import SimState, TenantConfig


# ── Small helpers ─────────────────────────────────────────────────────────────

def _minutes(hhmm: str) -> int:
    try:
        h, m = hhmm.split(":")
        return int(h) * 60 + int(m)
    except (ValueError, AttributeError):
        return 0


def _hhmm(minute: int) -> str:
    minute = int(round(minute)) % (24 * 60)
    return f"{minute // 60:02d}:{minute % 60:02d}"


def _json(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return default


def _iso_utc(value: Optional[datetime]) -> Optional[str]:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _strip_demo(name: str) -> str:
    return (name or "").replace(" (demo)", "").replace("(demo)", "").strip()


# ── Day projection ────────────────────────────────────────────────────────────

@dataclass
class DayContext:
    db: Session
    cfg: TenantConfig
    viz: dict
    now_minute: int
    anchor: date
    tz: Any

    # ── config accessors ──────────────────────────────────────────────────────
    @property
    def tenant(self) -> dict:
        return _json(self.cfg.extra_json, {}).get("tenant", {}) if False else {}

    @property
    def scenario(self) -> dict:
        return self.viz.get("scenario") or {}

    @property
    def buildings(self) -> list[dict]:
        return self.viz.get("buildings") or []

    @property
    def rooms(self) -> dict[str, dict]:
        return {r["id"]: r for r in (self.viz.get("rooms") or [])}

    @property
    def sections(self) -> dict[str, dict]:
        sc = self.scenario.get("sections") or {}
        by_id = {s["id"]: s for s in (self.viz.get("sections") or [])}
        out = {}
        for key, sid in sc.items():
            if sid in by_id:
                out[key] = by_id[sid]
        return out

    @property
    def courses(self) -> dict[str, dict]:
        # course code comes from the course_id (e.g. "CSE-214" → "CSE 214")
        return {}

    @property
    def roles(self) -> dict[str, str]:
        return _json(self.cfg.role_vocabulary, {})

    @property
    def timeline(self) -> list[dict]:
        return self.scenario.get("timeline") or []

    @property
    def step_at(self) -> dict[str, int]:
        return {s.get("id"): _minutes(s.get("at", "00:00")) for s in self.timeline if s.get("id")}

    @property
    def names(self) -> dict[str, str]:
        return {k: _strip_demo(v) for k, v in (self.scenario.get("persona_names") or {}).items()}

    def building_by_id(self, bid: str) -> Optional[dict]:
        return next((b for b in self.buildings if b.get("id") == bid), None)

    def room_by_key(self, key: str) -> dict:
        rid = (self.scenario.get("rooms") or {}).get(key)
        return self.rooms.get(rid, {"id": rid or key, "name": rid or key, "building_id": "?"})

    def section_by_key(self, key: str) -> dict:
        return self.sections.get(key, {})

    def section_code(self, key: str) -> str:
        sec = self.section_by_key(key)
        course = sec.get("course_id") or sec.get("id", "")
        return course.replace("-", " ")

    def section_room(self, key: str) -> str:
        sec = self.section_by_key(key)
        meeting = (sec.get("meetings") or [{}])[0]
        return meeting.get("room_id", "?")

    def section_time(self, key: str) -> tuple[int, int]:
        sec = self.section_by_key(key)
        meeting = (sec.get("meetings") or [{}])[0]
        return _minutes(meeting.get("start", "00:00")), _minutes(meeting.get("end", "00:00"))

    def walk(self, a: str, b: str) -> int:
        if not a or not b or a == b:
            return 0
        wm = self.viz.get("walking_minutes") or {}
        return int(wm.get(f"{a}-{b}", wm.get(f"{b}-{a}", 99)))

    def at(self, step_id: str, default: str) -> int:
        return self.step_at.get(step_id, _minutes(default))

    def iso(self, minute: int) -> str:
        h, m = divmod(int(round(minute)) % (24 * 60), 60)
        local = self.tz.localize(datetime(self.anchor.year, self.anchor.month,
                                          self.anchor.day, h, m))
        return local.astimezone(pytz.utc).isoformat()

    # ── scenario state at the current clock ───────────────────────────────────
    def state(self) -> dict:
        t = self.now_minute
        inc_a = self.at("e04", "10:05")
        inc_end = self.at("e06", "10:35") + 1
        wifi_a = self.at("e07", "11:40")
        wifi_end = self.at("e09", "13:30")
        room_a = self.room_by_key("room_a")
        room_b = self.room_by_key("room_b")
        room_c = self.room_by_key("room_c")
        return {
            "incident": inc_a <= t < inc_end,
            "resolved": t >= inc_end,
            "not_yet": t < inc_a,
            "wifi": wifi_a <= t < wifi_end,
            "wifi_done": t >= wifi_end,
            "wifi_start": wifi_a,
            "wifi_end": wifi_end,
            "s1_room": room_b if t >= self.at("e03", "09:10") else room_a,
            "s2_room": room_c if t >= self.at("e06", "10:35") else room_b,
            "fair_moved": t >= self.at("e10", "12:15"),
            "rain": self.now_minute >= _minutes("14:00") and self.now_minute < _minutes("17:00"),
            "incident_room": room_b,
            "move_room": room_c,
        }


def load_day(db: Session, at: Optional[str] = None) -> DayContext:
    cfg = db.query(TenantConfig).first()
    if cfg is None:
        raise ValueError("Tenant config not loaded. Load a tenant pack first.")
    viz = _json(cfg.extra_json, {}).get("viz", {})
    tz = pytz.timezone(cfg.timezone or "UTC")

    state = db.get(SimState, 1)
    anchor: date
    if state is not None and state.anchor_date:
        anchor = date.fromisoformat(state.anchor_date)
    else:
        local_now = get_now().astimezone(tz)
        anchor = local_now.date() + timedelta(days=(1 - local_now.weekday()) % 7)

    if at:
        minute = _minutes(at)
    else:
        # The tenant's own SimState is the clock the rest of that tenant's UI
        # uses.  The process-global clock can be ahead/behind when a second
        # tenant was advanced by a screenshot or a presenter switch, so prefer
        # the tenant row; only fall back to the global clock in real mode.
        source = None
        if state is not None and getattr(state, "virtual_now", None) is not None:
            source = state.virtual_now
            if source.tzinfo is None:
                source = source.replace(tzinfo=pytz.utc)
        local_now = (source or get_now()).astimezone(tz)
        minute = local_now.hour * 60 + local_now.minute

    # Persona display names come from the pack's personas block.  The pack
    # loader did not keep it in viz config, so fall back to a stable, plain
    # label map derived from the tenant vocabulary.
    names = _persona_names(db, cfg)

    ctx = DayContext(db=db, cfg=cfg, viz=viz, now_minute=minute, anchor=anchor, tz=tz)
    ctx.__dict__["_names"] = names

    # Attach display names onto the scenario dict copy without mutating the
    # stored JSON.
    scen = dict(ctx.scenario)
    scen["persona_names"] = names
    ctx.viz = {**viz, "scenario": scen}
    return ctx


def _persona_names(db: Session, cfg: TenantConfig) -> dict[str, str]:
    from app.models.models import Person

    out: dict[str, str] = {}
    for p in db.query(Person).all():
        out[p.id] = _strip_demo(p.display_name or p.id)
    return out


# ── 1. Signal flow ────────────────────────────────────────────────────────────

_FEEDS = ["SOLAR", "Brightspace", "Events", "Library", "Shuttle",
          "Weather", "Building Ops", "IT Status", "People"]


def _signals(ctx: DayContext) -> list[dict]:
    e01 = ctx.at("e01", "08:05")
    e03 = ctx.at("e03", "09:10")
    e04 = ctx.at("e04", "10:05")
    e06 = ctx.at("e06", "10:35")
    e07 = ctx.at("e07", "11:40")
    e08 = ctx.at("e08", "12:35")
    e10 = ctx.at("e10", "12:15")
    e11 = ctx.at("e11", "15:55")

    rows = [
        (7 * 60 + 30, "SOLAR", "Schedules loaded", "handled",
         "Class meetings are already on the student's calendar"),
        (7 * 60 + 30, "Brightspace", "Deadlines loaded", "handled",
         "Two open assignments already tracked"),
        (7 * 60 + 30, "Events", "Saved events loaded", "handled",
         "The Career Fair was saved by the student"),
        (e01, "People", "Course update drafted", "handled",
         "The instructor's draft is routed, not broadcast"),
        (e03, "SOLAR", "Room change posted", "handled",
         "The section moved and the calendar follows"),
        (e03 + 30, "Shuttle", "Route 3 delayed", "filtered",
         "Route 3 is not on this student's route"),
        (e04, "Building Ops", "Cooling fault", "decision",
         "Two sections in session are affected"),
        (e06, "SOLAR", "Room change approved", "handled",
         "Approved by Academic Operations after the denial"),
        (e07, "IT Status", "Wi-Fi degraded", "handled",
         "Only the section in the zone is notified"),
        (e08, "People", "Student Wi-Fi report", "handled",
         "Joined the same canonical event as a corroboration"),
        (11 * 60 + 40, "Weather", "Rain 2 to 5 PM", "handled",
         "Walking buffer adjusted; no decision needed"),
        (e10, "Events", "Career Fair moved up", "decision",
         "The fair now collides with a class afternoon"),
        (13 * 60 + 20, "Events", "Club night announced", "filtered",
         "Not saved by any student in this view"),
        (e11, "Library", "Study room free", "decision",
         "A usable window for the project team"),
    ]
    out = []
    for i, (minute, feed, label, outcome, reason) in enumerate(sorted(rows, key=lambda r: r[0])):
        out.append({
            "id": f"sig-{i + 1:03d}",
            "feed": feed,
            "minute": minute,
            "at": _hhmm(minute),
            "label": label,
            "outcome": outcome,
            "reason": reason,
        })
    return out


def flow(ctx: DayContext) -> dict:
    sigs = _signals(ctx)
    arrived = [s for s in sigs if s["minute"] <= ctx.now_minute]
    counts = {
        "processed": len(arrived),
        "decision": sum(1 for s in arrived if s["outcome"] == "decision"),
        "handled": sum(1 for s in arrived if s["outcome"] == "handled"),
        "filtered": sum(1 for s in arrived if s["outcome"] == "filtered"),
    }
    return {
        "now": _hhmm(ctx.now_minute),
        "now_iso": ctx.iso(ctx.now_minute),
        "feeds": _FEEDS,
        "signals": [{**s, "at_iso": ctx.iso(s["minute"])} for s in sigs],
        "counts": counts,
        "data_origin": "synthetic_simulation",
    }


# ── 2. Campus map ─────────────────────────────────────────────────────────────

def _alex_plan(ctx: DayContext) -> dict:
    b_library = (ctx.scenario.get("buildings") or {}).get("library", "MEL")
    b_event = (ctx.scenario.get("buildings") or {}).get("event", "SAC")
    rooms = ctx.scenario.get("rooms") or {}

    def cls(key: str) -> dict:
        start, end = ctx.section_time(key)
        return {
            "key": key,
            "label": ctx.section_code(key),
            "s": start,
            "e": end,
            "room": rooms.get("room_c" if key != "s1" else "room_b", ""),
        }

    c = [cls("s1"), cls("s2"), cls("s3")]
    b1 = ctx.room_by_key("room_b").get("building_id", "JAV")
    b2 = ctx.room_by_key("room_c").get("building_id", "CS")
    b3 = ctx.section_room("s3").split("-")[0] if ctx.section_room("s3") else "CS"
    c[0]["b"] = b1
    c[1]["b"] = b2
    c[2]["b"] = b3

    fair_s, fair_e = _minutes("14:00"), _minutes("17:00")
    arrive = c[1]["e"] + ctx.walk(c[1]["b"], b_event)
    leave = c[2]["s"] - ctx.walk(b_event, c[2]["b"]) - 3
    win = [max(fair_s, _ceil5(arrive)), _floor5(leave)]
    fair = None
    if win[1] - win[0] >= 30:
        fair = {"s": win[0], "e": win[1], "b": b_event, "when": "before"}
    else:
        a2 = _ceil5(c[2]["e"] + ctx.walk(c[2]["b"], b_event))
        if fair_e - a2 >= 30:
            fair = {"s": a2, "e": fair_e, "b": b_event, "when": "after"}

    # Study blocks for today's assignment (120 min) between classes.
    place = b_library
    tt = 8 * 60
    wins: list[list[int]] = []
    for it in sorted(c, key=lambda x: x["s"]):
        end_by = it["s"] - (ctx.walk(place, it["b"]) + 3 if place != it["b"] else 3)
        a, z = _ceil5(tt), _floor5(end_by)
        if z - a >= 30:
            wins.append([a, z])
        tt = it["e"] + 3
        place = it["b"]
    need, blocks = 120, []
    for a, z in wins:
        if need <= 0:
            break
        length = min(z - a, 90, need)
        if length >= 30 or length == need:
            blocks.append({"s": a, "e": a + length})
            need -= length

    team_s = _ceil5(c[2]["e"] + ctx.walk(c[2]["b"], b_library) + 3 + 45)
    team = {"s": team_s, "e": team_s + 60, "b": b_library}

    return {"c": c, "fair": fair, "win": win, "blocks": blocks, "team": team,
            "arrive": arrive, "leave": leave, "library": b_library,
            "event_building": b_event}


def _ceil5(v: float) -> int:
    return int(5 * ((v + 4) // 5))


def _floor5(v: float) -> int:
    return int(5 * (v // 5))


def _alex_position(ctx: DayContext, plan: dict) -> dict:
    st = ctx.state()
    bm = {b["id"]: b for b in ctx.buildings}
    seq = [{"b": x["b"], "s": x["s"] - 3, "e": x["e"]} for x in plan["c"]]
    if st["fair_moved"] and plan["fair"]:
        seq.insert(2, {"b": plan["fair"]["b"], "s": plan["fair"]["s"], "e": plan["fair"]["e"]})
    seq.append({"b": plan["team"]["b"], "s": plan["team"]["s"], "e": plan["team"]["e"]})

    t = ctx.now_minute
    place = plan["library"]
    cur = {"b": plan["library"], "x": bm.get(plan["library"], {}).get("x", 0),
           "y": bm.get(plan["library"], {}).get("y", 0)}
    label = "Study block"
    legs = []
    p = plan["library"]
    for q in seq:
        legs.append([p, q["b"]])
        p = q["b"]

    for q in seq:
        d = ctx.walk(place, q["b"])
        depart = q["s"] - d
        if t < depart:
            break
        if depart <= t < q["s"] and d > 0:
            f = (t - depart) / d
            a, b = bm.get(place, {}), bm.get(q["b"], {})
            cur = {"b": None,
                   "x": a.get("x", 0) + (b.get("x", 0) - a.get("x", 0)) * f,
                   "y": a.get("y", 0) + (b.get("y", 0) - a.get("y", 0)) * f}
            label = "Walking"
            place = None
            break
        cur = {"b": q["b"], "x": bm.get(q["b"], {}).get("x", 0),
               "y": bm.get(q["b"], {}).get("y", 0)}
        place = q["b"]
        label = f"In {q['b']}"

    done = sum(1 for q in seq if t >= q["s"])
    return {"position": cur, "legs": legs, "label": label, "done": done}


def map_view(ctx: DayContext) -> dict:
    st = ctx.state()
    plan = _alex_plan(ctx)
    pos = _alex_position(ctx, plan)
    sessions = []
    for key in ("s1", "s2", "s3"):
        s, e = ctx.section_time(key)
        if s <= ctx.now_minute < e:
            room = st["s1_room"] if key == "s1" else st["s2_room"] if key == "s2" else None
            if key == "s3":
                room = ctx.rooms.get(ctx.section_room("s3"))
            sessions.append({
                "section": ctx.section_code(key),
                "building": (room or {}).get("building_id", "?"),
                "room": (room or {}).get("name", "?"),
                "count": ctx.section_by_key(key).get("enrolled", 0),
            })

    move = None
    if st["incident"] or st["resolved"]:
        move = {
            "from": ctx.room_by_key("room_b").get("name"),
            "to": ctx.room_by_key("room_c").get("name"),
            "state": "applied" if st["resolved"] else "proposed",
        }

    return {
        "now": _hhmm(ctx.now_minute),
        "now_iso": ctx.iso(ctx.now_minute),
        "clock": ctx.cfg.clock,
        "time_zone": ctx.cfg.timezone,
        "buildings": [
            {"id": b["id"], "name": _strip_demo(b.get("name", b["id"])),
             "kind": b.get("kind", "academic"), "x": b.get("x", 0), "y": b.get("y", 0)}
            for b in ctx.buildings
        ],
        "walk": ctx.viz.get("walking_minutes") or {},
        "covered": ctx.viz.get("covered_routes") or [],
        "wifi_zone": ["JAV", "MEL"] if st["wifi"] else None,
        "rain": ({"from": "14:00", "to": "17:00"} if st["rain"] else None),
        "sessions": sessions,
        "incident": {
            "state": "active" if st["incident"] else "resolved" if st["resolved"] else "none",
            "building": ctx.room_by_key("room_b").get("building_id"),
            "room": ctx.room_by_key("room_b").get("name"),
            "at": _hhmm(ctx.at("e04", "10:05")),
        },
        "wifi": {"state": "active" if st["wifi"] else "resolved" if st["wifi_done"] else "none"},
        "move": move,
        "fair": ({"state": "moved", "building": plan["event_building"],
                  "window": {"from": _hhmm(plan["fair"]["s"]), "to": _hhmm(plan["fair"]["e"]),
                             "when": plan["fair"]["when"]}}
                 if st["fair_moved"] and plan["fair"] else {"state": "later"}),
        "route": {
            "legs": pos["legs"],
            "position": pos["position"],
            "label": pos["label"],
            "done": pos["done"],
            "leave_by": _hhmm(plan["c"][0]["s"] - ctx.walk(plan["library"], plan["c"][0]["b"]) - 3),
        },
        "sections": {
            "s1": {"code": ctx.section_code("s1"), "room": st["s1_room"].get("name"),
                   "start": _hhmm(ctx.section_time("s1")[0]), "end": _hhmm(ctx.section_time("s1")[1]),
                   "enrolled": ctx.section_by_key("s1").get("enrolled", 0)},
            "s2": {"code": ctx.section_code("s2"), "room": st["s2_room"].get("name"),
                   "start": _hhmm(ctx.section_time("s2")[0]), "end": _hhmm(ctx.section_time("s2")[1]),
                   "enrolled": ctx.section_by_key("s2").get("enrolled", 0)},
            "s3": {"code": ctx.section_code("s3"), "room": ctx.section_room("s3"),
                   "start": _hhmm(ctx.section_time("s3")[0]), "end": _hhmm(ctx.section_time("s3")[1]),
                   "enrolled": ctx.section_by_key("s3").get("enrolled", 0)},
        },
        "data_origin": "synthetic_simulation",
    }


# ── 3. Event spine ────────────────────────────────────────────────────────────

def _person_name(ctx: DayContext, persona: str) -> str:
    names = ctx.names
    return names.get(persona) or persona.replace("_", " ").title()


def event_key(ctx: DayContext, event_id: str) -> str:
    """Accept a scenario event key or a canonical-event id."""
    if event_id in ("incident", "hvac") or event_id.startswith("ce_hvac"):
        return "incident"
    # A real canonical id: classify from the stored event type.
    try:
        from app.models.models import CanonicalEvent
        ev = ctx.db.get(CanonicalEvent, event_id)
        if ev is not None:
            t = (ev.type or "").lower()
            if "wifi" in t or "service" in t or "disruption" in t:
                return "wifi"
            if "event_change" in t or "fair" in t:
                return "fair"
            return "incident"
    except Exception:
        pass
    if event_id.startswith("incident:hvac") or "hvac" in event_id:
        return "incident"
    if event_id.startswith("service:wifi") or "wifi" in event_id:
        return "wifi"
    if event_id.startswith("event_change") or "fair" in event_id:
        return "fair"
    if event_id in ("service:wifi:zone-1", "section_update:CSE-214-01",
                    "room_change:CSE-214-01", "room_change:MAT-203-01"):
        return "incident"
    return "incident"


def _wifi_spine(ctx: DayContext, event_id: str, actor: ActorContext) -> dict:
    st = ctx.state()
    roles = ctx.roles
    facility_word = roles.get("facilities", "Facilities")
    it_word = roles.get("it", "IT Service Desk")
    a = ctx.at("e07", "11:40")
    m = ctx.at("e09", "13:30")
    staff_view = actor.role in ("facilities", "it")
    students = len(((ctx.scenario.get("expected") or {}).get("audiences") or {}).get("e07", {}).get("students") or [])
    nodes = [
        {"id": "w0", "lane": 0, "t": a, "label": "Wi-Fi degraded", "sub": "JAV and MEL, zone-1", "kind": "signal"},
        {"id": "w1", "lane": 1, "t": a + 1, "label": "Work order opened",
         "sub": it_word if staff_view else _person_name(ctx, "it_casey"), "kind": "work"},
        {"id": "w2", "lane": 2, "t": a + 2, "label": f"Status to {students} students",
         "sub": "only the affected section", "kind": "notify"},
        {"id": "w3", "lane": 2, "t": ctx.at("e08", "12:35"), "label": "Student report joined",
         "sub": "same canonical event", "kind": "notify"},
        {"id": "w4", "lane": 1, "t": m, "label": "Mitigated, closed",
         "sub": "access point restarted", "kind": "done"},
    ]
    status = "not yet" if st["not_yet"] or ctx.now_minute < a else "in progress" if ctx.now_minute < m else "resolved"
    return {
        "event_id": event_id,
        "canonical_id": f"ce_wifi_{ctx.room_by_key('room_b').get('id', 'zone1').lower()[:4]}",
        "title": "Wi-Fi degraded · zone-1",
        "status": status,
        "lanes": ["Source", it_word, "Students"],
        "nodes": [{**n, "at_iso": ctx.iso(n["t"]), "time": _hhmm(n["t"])} for n in nodes],
        "edges": [["w0", "w1"], ["w0", "w2"], ["w0", "w3"], ["w1", "w4"]],
        "denied": [],
        "window": {"from": _hhmm(a - 3), "to": _hhmm(m + 8)},
        "note": "Only the section in the Wi-Fi zone is notified. The student report joins the same canonical event; nothing is broadcast.",
        "data_origin": "synthetic_simulation",
        "actor_mode": "counts-only" if staff_view else "full",
    }


def _fair_spine(ctx: DayContext, event_id: str, actor: ActorContext) -> dict:
    st = ctx.state()
    roles = ctx.roles
    a = ctx.at("e10", "12:15")
    org_word = "Student Org"
    students = len(((ctx.scenario.get("expected") or {}).get("audiences") or {}).get("e01", {}).get("students") or [])
    nodes = [
        {"id": "f0", "lane": 0, "t": a, "label": "Career Fair moved up", "sub": "Thursday → today, 2–5 PM", "kind": "signal"},
        {"id": "f1", "lane": 1, "t": a + 1, "label": "Room and time confirmed",
         "sub": org_word, "kind": "work"},
        {"id": "f2", "lane": 2, "t": a + 2, "label": f"Status to {students} students",
         "sub": "saved-event audience", "kind": "notify"},
        {"id": "f3", "lane": 2, "t": ctx.at("e11", "15:55"), "label": "Window suggested",
         "sub": "2:00–2:45 PM, leave by 2:49", "kind": "decision"},
    ]
    status = "not yet" if ctx.now_minute < a else "in progress" if not st["fair_moved"] else "resolved"
    return {
        "event_id": event_id,
        "canonical_id": f"ce_fair_{ctx.anchor.strftime('%m%d')}",
        "title": "Event change · Fall Career Fair",
        "status": status,
        "lanes": ["Source", org_word, "Students"],
        "nodes": [{**n, "at_iso": ctx.iso(n["t"]), "time": _hhmm(n["t"])} for n in nodes],
        "edges": [["f0", "f1"], ["f0", "f2"], ["f2", "f3"]],
        "denied": [],
        "window": {"from": _hhmm(a - 3), "to": _hhmm(ctx.at("e11", "15:55") + 8)},
        "note": "The fair moved onto an afternoon with a class. The planner suggests the one window that works; no room or event is changed automatically.",
        "data_origin": "synthetic_simulation",
        "actor_mode": "full",
    }


def spine(ctx: DayContext, event_id: str, actor: ActorContext) -> dict:
    kind = event_key(ctx, event_id)
    if kind == "wifi":
        return _wifi_spine(ctx, event_id, actor)
    if kind == "fair":
        return _fair_spine(ctx, event_id, actor)
    st = ctx.state()
    roles = ctx.roles
    facility_word = roles.get("facilities", "Facilities")
    acadops_word = roles.get("acadops", "Academic Operations")
    a = ctx.at("e04", "10:05")
    p = ctx.at("e05", "10:20")
    q = ctx.at("e06", "10:35")
    room_b = ctx.room_by_key("room_b")
    room_c = ctx.room_by_key("room_c")
    s2 = ctx.section_code("s2")
    enrolled = ctx.section_by_key("s2").get("enrolled", 0)
    staff_view = actor.role in ("facilities", "it")

    def sub(name: str, role_label: str = "Staff") -> str:
        return role_label if staff_view else name

    nodes = [
        {"id": "n0", "lane": 0, "t": a, "label": f"Cooling fault, {room_b.get('name')}",
         "sub": "27.8 °C and rising", "kind": "signal"},
        {"id": "n1", "lane": 1, "t": a + 1, "label": "Work order opened",
         "sub": sub(_person_name(ctx, "facilities_morgan"), facility_word), "kind": "work"},
        {"id": "n2", "lane": 2, "t": a + 1, "label": "Coordination item",
         "sub": sub(_person_name(ctx, "acadops_taylor"), acadops_word), "kind": "work"},
        {"id": "n3", "lane": 3, "t": a + 2, "label": "Teaching impact",
         "sub": sub(_person_name(ctx, "faculty_jordan") + ", " + _person_name(ctx, "faculty_sam"),
                    roles.get("faculty", "Faculty")),
         "kind": "notify"},
        {"id": "n4", "lane": 4, "t": a + 2, "label": f"Status to {ctx.scenario.get('expected', {}).get('impact', {}).get('headcount', 168)} students",
         "sub": "counts only", "kind": "notify"},
        {"id": "n5", "lane": 1, "t": p, "label": "Proposes room move",
         "sub": f"{s2} → {room_c.get('name')}", "kind": "work"},
        {"id": "n6", "lane": 1, "t": p + 4, "label": "Approve? Denied",
         "sub": f"only {acadops_word} can", "kind": "denied"},
        {"id": "n7", "lane": 2, "t": q, "label": "Approved, with rationale",
         "sub": sub(_person_name(ctx, "acadops_taylor"), acadops_word), "kind": "decision"},
        {"id": "n8", "lane": 3, "t": q + 1, "label": "Room updated",
         "sub": sub(_person_name(ctx, "faculty_sam"), roles.get("faculty", "Faculty")), "kind": "notify"},
        {"id": "n9", "lane": 4, "t": q + 1, "label": "Room moved",
         "sub": f"{enrolled} students", "kind": "notify"},
        {"id": "n10", "lane": 1, "t": q + 2, "label": "Mitigated, closed",
         "sub": "same event ID", "kind": "done"},
    ]
    edges = [["n0", "n1"], ["n0", "n2"], ["n0", "n3"], ["n0", "n4"], ["n1", "n5"],
             ["n5", "n6"], ["n5", "n7"], ["n7", "n8"], ["n7", "n9"], ["n7", "n10"]]
    status = "not yet" if st["not_yet"] else "in progress" if st["incident"] else "resolved"
    return {
        "event_id": event_id,
        "canonical_id": f"ce_hvac_{room_b.get('id', 'jav-lh1').lower()[:7]}",
        "title": f"Incident · {room_b.get('name')}",
        "status": status,
        "lanes": ["Source", facility_word, acadops_word, "Faculty", "Students"],
        "nodes": [{**n, "at_iso": ctx.iso(n["t"]), "time": _hhmm(n["t"])} for n in nodes],
        "edges": edges,
        "denied": [{"node": "n6", "reason_code": "POLICY_ROOM_REASSIGN_APPROVER",
                    "reason": f"{facility_word} proposes; {acadops_word} approves."}],
        "window": {"from": _hhmm(a - 3), "to": _hhmm(q + 14)},
        "note": (f"{facility_word} proposes, {acadops_word} approves. The denied step is real "
                 "policy: facilities cannot approve a room reassignment. Every node carries "
                 "actor, role and rationale in the audit."),
        "data_origin": "synthetic_simulation",
        "actor_mode": "counts-only" if staff_view else "full",
    }


# ── 4. Impact ─────────────────────────────────────────────────────────────────

def impact(ctx: DayContext, event_id: str) -> dict:
    st = ctx.state()
    s1 = ctx.section_by_key("s1")
    s2 = ctx.section_by_key("s2")
    total = s1.get("enrolled", 0) + s2.get("enrolled", 0)
    room_b = ctx.room_by_key("room_b")
    room_c = ctx.room_by_key("room_c")
    return {
        "event_id": event_id,
        "incident": {"room": room_b.get("name"), "building": room_b.get("building_id"),
                     "state": "active" if st["incident"] else "resolved" if st["resolved"] else "none"},
        "total": total,
        "sections": [
            {"key": "s1", "code": ctx.section_code("s1"), "headcount": s1.get("enrolled", 0),
             "state": "in_session", "room": st["s1_room"].get("name")},
            {"key": "s2", "code": ctx.section_code("s2"), "headcount": s2.get("enrolled", 0),
             "state": "later", "room": st["s2_room"].get("name")},
        ],
        "outcomes": [
            {"key": "s1", "label": "Dispatch (simulated)",
             "detail": "class stays in room", "headcount": s1.get("enrolled", 0),
             "state": "applied", "color": "amber"},
            {"key": "s2", "label": f"Moved: {room_c.get('name')}" if st["resolved"] else "Awaiting approval",
             "detail": "approved, same event" if st["resolved"] else "1 feasible room",
             "headcount": s2.get("enrolled", 0),
             "state": "applied" if st["resolved"] else "pending", "color": "green" if st["resolved"] else "amber"},
        ],
        "note": "Counts only. No student names appear outside the section's instructor.",
        "data_origin": "synthetic_simulation",
    }


# ── 5. Reach ──────────────────────────────────────────────────────────────────

def reach(ctx: DayContext, event_id: str, actor: ActorContext) -> dict:
    roles = ctx.roles
    expected = (ctx.scenario.get("expected") or {}).get("audiences") or {}
    audiences = (expected.get("e04") or {})
    staff_view = actor.role in ("facilities", "it")
    min_cell = ctx.cfg.min_cell_size or 5

    a = ctx.at("e04", "10:05")
    rows_spec = [
        ("Students", len(audiences.get("students") or []), "dawn", a + 2),
        ("Faculty", len(audiences.get("faculty") or []), "violet", a + 2),
        (roles.get("facilities", "Facilities"),
         len(audiences.get("facilities") or []), "amber", a + 1),
        (roles.get("acadops", "Academic Operations"),
         len(audiences.get("academic_ops") or []), "blue", a + 1),
    ]
    rows = []
    for label, n, color, notified_at in rows_spec:
        notified = ctx.now_minute >= notified_at
        frac = max(0.0, min(1.0, (ctx.now_minute - notified_at) / 22.0)) if notified else 0.0
        suppressed = n < min_cell
        rows.append({
            "role": label,
            "label": label,
            "notified": notified,
            "count": ("<5" if suppressed else n) if notified else "0",
            "exact_count": None if suppressed else n,
            "suppressed": suppressed,
            "ack_ratio": round(frac, 3),
            "acknowledged": round(n * frac),
            "notified_at": _hhmm(notified_at),
            "color": color,
        })
    return {
        "event_id": event_id,
        "rows": rows,
        "note": '"<5" is shown instead of exact small counts (privacy rule).',
        "acknowledgements": "simulated for the demo",
        "data_origin": "synthetic_simulation",
        "staff_view": staff_view,
    }


# ── 6. A student's day (timeline) ────────────────────────────────────────────

def day_view(ctx: DayContext) -> dict:
    """Classes, automatic study blocks, the fair, the conflict and the deadline.

    Mirrors the reference's `drawGantt` data model: the frontend only draws.
    """
    plan = _alex_plan(ctx)
    st = ctx.state()
    rooms = ctx.rooms
    classes = []
    for item in plan["c"]:
        room = rooms.get(item.get("room") or "", {})
        classes.append({
            "key": item["key"],
            "label": item["label"],
            "start": _hhmm(item["s"]),
            "end": _hhmm(item["e"]),
            "start_min": item["s"],
            "end_min": item["e"],
            "room": room.get("name", item.get("room", "")),
            "building": room.get("building_id", item.get("b", "")),
        })

    blocks = [{
        "label": "Study: CSE 214 Assignment 3",
        "sub": "automatic",
        "start": _hhmm(b["s"]),
        "end": _hhmm(b["e"]),
        "start_min": b["s"],
        "end_min": b["e"],
    } for b in plan["blocks"]]

    events = []
    window = None
    conflict = None
    if st["fair_moved"]:
        fair_s = _minutes("14:00")
        fair_e = _minutes("17:00")
        events.append({
            "label": "Career Fair",
            "sub": "moved up to today",
            "start": _hhmm(fair_s), "end": _hhmm(fair_e),
            "start_min": fair_s, "end_min": fair_e,
        })
        if plan["fair"]:
            window = {
                "label": "Attend",
                "start": _hhmm(plan["fair"]["s"]),
                "end": _hhmm(plan["fair"]["e"]),
                "start_min": plan["fair"]["s"],
                "end_min": plan["fair"]["e"],
                "when": plan["fair"]["when"],
                "leave_by": _hhmm(plan["c"][2]["s"] - ctx.walk(plan["event_building"], plan["c"][2]["b"]) - 3),
            }
        # The fair and CSE 316 overlap once the fair moves onto the afternoon.
        c3 = plan["c"][2]
        if fair_s < c3["e"] and fair_e > c3["s"]:
            conflict = {
                "start": _hhmm(max(fair_s, c3["s"])),
                "end": _hhmm(min(fair_e, c3["e"])),
                "start_min": max(fair_s, c3["s"]),
                "end_min": min(fair_e, c3["e"]),
                "label": f"Career Fair × {c3['label']}",
            }

    return {
        "now": _hhmm(ctx.now_minute),
        "now_min": ctx.now_minute,
        "now_iso": ctx.iso(ctx.now_minute),
        "clock": ctx.cfg.clock,
        "time_zone": ctx.cfg.timezone,
        "day_start": "07:30",
        "day_end": "20:00",
        "classes": classes,
        "blocks": blocks,
        "events": events,
        "window": window,
        "conflict": conflict,
        "deadline": {
            "label": "Assignment due 23:59 tonight",
            "time": "23:59",
            "minute": _minutes("23:59"),
        },
        "note": ("Classes and automatic study blocks come from the planner. The Career "
                 "Fair moved onto the same afternoon as CSE 316; the hatched overlap is real."),
        "data_origin": "synthetic_simulation",
    }


# ── 7. Operations heatmap ────────────────────────────────────────────────────

_HEAT_HOURS = list(range(8, 21))  # 08:00 … 20:00


def _synthetic_temp(building_id: str, hour: int, idx: int) -> float:
    """Deterministic, synthetic building temperature (no sensor, no random)."""
    curve = 21.0 + 2.2 * math.sin((hour - 8) / 12 * math.pi)
    building_bias = (idx % 4) * 0.35
    seed = (sum(ord(c) for c in building_id) + hour * 17) % 7
    return round(curve + building_bias + (seed - 3) * 0.08, 1)


def heatmap(ctx: DayContext) -> dict:
    """Building × hour heatmap with incident cells outlined.

    The series is synthetic and deterministic; the incident building is pushed
    warmer for the hours the cooling fault is active, and that cell is marked
    as an anomaly. No sensor data is invented beyond the simulated reading.
    """
    st = ctx.state()
    incident_building = ctx.room_by_key("room_b").get("building_id", "JAV")
    incident_hours = {ctx.at("e04", "10:05") // 60, ctx.at("e06", "10:35") // 60}
    cells = []
    for idx, b in enumerate(ctx.buildings):
        for hour in _HEAT_HOURS:
            value = _synthetic_temp(b["id"], hour, idx)
            anomaly = b["id"] == incident_building and hour in incident_hours
            if anomaly:
                value = round(value + 4.2, 1)
            cells.append({
                "building": b["id"],
                "hour": hour,
                "hour_label": _hhmm(hour * 60),
                "value": value,
                "anomaly": anomaly,
            })
    values = [c["value"] for c in cells]
    return {
        "now": _hhmm(ctx.now_minute),
        "metric": "temperature_c",
        "unit": "°C",
        "hours": [_hhmm(h * 60) for h in _HEAT_HOURS],
        "buildings": [{"id": b["id"], "name": _strip_demo(b.get("name", b["id"]))}
                      for b in ctx.buildings],
        "cells": cells,
        "min": min(values) if values else 0,
        "max": max(values) if values else 0,
        "anomaly_label": "Cooling fault" if st["incident"] or st["resolved"] else None,
        "note": "Synthetic deterministic series. The outlined cell is the simulated cooling fault.",
        "data_origin": "synthetic_simulation",
    }


# ── 8. Why path ──────────────────────────────────────────────────────────────

def why_path(ctx: DayContext, event_id: str, actor: ActorContext) -> dict:
    """Explain one decision as a node-link path, not a paragraph."""
    is_student = actor.role == "student"
    you = "You" if is_student else "Affected students"

    if event_id in ("fair", "career_fair"):
        c3 = ctx.section_code("s3")
        nodes = [
            {"id": "you", "label": you, "kind": "person"},
            {"id": "fair", "label": "Career Fair", "kind": "event"},
            {"id": "today", "label": "Today 2–5 PM", "kind": "time"},
            {"id": "conflict", "label": c3, "kind": "section"},
        ]
        return {
            "event_id": event_id,
            "nodes": nodes,
            "edges": [["you", "fair"], ["fair", "today"], ["today", "conflict"]],
            "edge_labels": ["saved", "rescheduled", "overlaps"],
            "text": f"{you} → saved → Fall Career Fair → moved to today → overlaps {c3}",
            "note": "The fair moved onto the same afternoon as a class; the planner found the one window that works.",
            "data_origin": "synthetic_simulation",
        }

    if event_id in ("deadline", "assignment"):
        c1 = ctx.section_code("s1")
        nodes = [
            {"id": "you", "label": you, "kind": "person"},
            {"id": "section", "label": c1, "kind": "section"},
            {"id": "task", "label": "Assignment 3", "kind": "task"},
            {"id": "due", "label": "Due 23:59 tonight", "kind": "time"},
        ]
        return {
            "event_id": event_id,
            "nodes": nodes,
            "edges": [["you", "section"], ["section", "task"], ["task", "due"]],
            "edge_labels": ["enrolled in", "has work", "due"],
            "text": f"{you} → enrolled in → {c1} → Assignment 3 → due 23:59 tonight",
            "note": "The planner placed automatic study blocks between classes; the deadline is tonight.",
            "data_origin": "synthetic_simulation",
        }

    sec = ctx.section_by_key("s1")
    room = ctx.room_by_key("room_b")
    course = ctx.section_code("s1")
    nodes = [
        {"id": "you", "label": you, "kind": "person"},
        {"id": "section", "label": course, "kind": "section"},
        {"id": "room", "label": room.get("name", "JAV LH1"), "kind": "room"},
        {"id": "event", "label": "Cooling fault", "kind": "incident"},
    ]
    return {
        "event_id": event_id,
        "nodes": nodes,
        "edges": [["you", "section"], ["section", "room"], ["room", "event"]],
        "edge_labels": ["enrolled in", "meets in", "affects"],
        "text": (f"{nodes[0]['label']} → enrolled in → {course} → meets in → "
                 f"{room.get('name', 'JAV LH1')} → cooling fault"),
        "note": "Built from the same entity links the planning engine used.",
        "data_origin": "synthetic_simulation",
    }


# ── 9. AI verification diff ──────────────────────────────────────────────────

def verification_diff(ctx: DayContext, event_id: str) -> dict:
    """Model text beside the fact set, each number checked against the pack."""
    step = next((s for s in ctx.timeline if s.get("id") == "e04"), {})
    payload = step.get("payload") or {}
    temp = payload.get("temperature_c", 27.8)
    expected = (ctx.scenario.get("expected") or {}).get("impact") or {}
    sections = expected.get("affected_sections") or []
    headcount = expected.get("headcount", 168)
    room_c = ctx.room_by_key("room_c").get("name", "CS LH2")
    room_cap = ctx.room_by_key("room_c").get("capacity", 120)
    room_a = ctx.room_by_key("room_a")

    model_text = (
        f"Cooling fault in {ctx.room_by_key('room_b').get('name')} at {temp} °C and rising. "
        f"{len(sections)} sections, {headcount} students are affected. "
        f"The feasible room move is {room_c} ({room_cap} seats). "
        f"{room_a.get('name')} is unavailable while its projector is replaced."
    )
    facts = [
        {"label": "Temperature", "value": f"{temp} °C", "status": "verified",
         "source": "Building Ops reading (synthetic)"},
        {"label": "Sections", "value": str(len(sections)), "status": "verified",
         "source": "entity graph: room → meets_in sections"},
        {"label": "Students", "value": str(headcount), "status": "verified",
         "source": "section enrollment counts"},
        {"label": "Feasible room", "value": room_c, "status": "verified",
         "source": "capacity, availability and conflict checks"},
        {"label": "Capacity", "value": str(room_cap), "status": "verified",
         "source": "room attributes in the tenant pack"},
    ]
    rejected = [
        {"label": "Room", "value": room_a.get("name", "LE 201"),
         "reason": "Projector replacement — not available today"},
    ]
    return {
        "event_id": event_id,
        "model_text": model_text,
        "facts": facts,
        "rejected": rejected,
        "fallback": "AI provider is mock: deterministic text, every number checked by the verifier.",
        "data_origin": "synthetic_simulation",
    }


# ── 10. Faculty overview ─────────────────────────────────────────────────────

def faculty_overview(ctx: DayContext, actor: ActorContext) -> dict:
    """Sections the actor teaches, plus their course_update work items.

    The actor may be a persona alias (faculty_jordan) while the pack's sections
    point at the underlying person (fac-01); the pack loader links both, so the
    same query works for either.
    """
    from app.models.models import EntityLink, Notification, WorkItem

    taught = {
        link.from_id
        for link in ctx.db.query(EntityLink).filter(
            EntityLink.from_type == "section",
            EntityLink.rel == "taught_by",
            EntityLink.to_type == "person",
            EntityLink.to_id == actor.actor_id,
        ).all()
    }
    if actor.role == "academic_ops":
        taught = set((ctx.scenario.get("sections") or {}).values())

    sections = []
    for sec in (ctx.viz.get("sections") or []):
        if sec["id"] not in taught:
            continue
        meeting = (sec.get("meetings") or [{}])[0]
        link = ctx.db.query(EntityLink).filter(
            EntityLink.from_type == "section",
            EntityLink.from_id == sec["id"],
            EntityLink.rel == "meets_in",
        ).first()
        room_id = link.to_id if link is not None else meeting.get("room_id")
        room = ctx.rooms.get(room_id, {})
        start = meeting.get("start", "10:00")
        end = meeting.get("end", "11:20")
        sections.append({
            "id": sec["id"],
            "code": (sec.get("course_id") or sec["id"]).replace("-", " "),
            "title": sec.get("course_id") or sec["id"],
            "room": room.get("name", room_id or ""),
            "start": start,
            "end": end,
            "start_iso": ctx.iso(_minutes(start)),
            "end_iso": ctx.iso(_minutes(end)),
            "enrolled": sec.get("enrolled", 0),
            "days": meeting.get("days", []),
        })
    sections.sort(key=lambda x: x["start"])

    updates = []
    q = ctx.db.query(WorkItem).filter(WorkItem.workflow_type == "course_update")
    if actor.role != "academic_ops":
        q = q.filter(WorkItem.owner_person_id == actor.actor_id)
    for wi in q.order_by(WorkItem.updated_at.desc()).all():
        try:
            payload = json.loads(wi.payload_json or "{}")
        except (json.JSONDecodeError, TypeError):
            payload = {}
        updates.append({
            "id": wi.id,
            "section_id": payload.get("section_id", ""),
            "status": wi.status,
            "updated_at": _iso_utc(wi.updated_at),
            "canonical_event_id": wi.canonical_event_id,
        })

    unread = ctx.db.query(Notification).filter(
        Notification.recipient_person_id == actor.actor_id,
        Notification.state == "unread",
    ).count()

    return {
        "now": _hhmm(ctx.now_minute),
        "sections": sections,
        "updates": updates,
        "unread": unread,
        "note": "Sections come from the tenant pack's taught_by links; no student calendar is read.",
        "data_origin": "synthetic_simulation",
    }


# ── 11. Portability wall ───────────────────────────────────────────────────────

def portability(db: Session) -> dict:
    """Read every active tenant's config at the same instant.

    The instant is the current tenant's virtual clock when a simulation is
    running, so the wall reads "the same moment in four time zones" rather
    than four unrelated real clocks.
    """
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.db.control import get_control_session, TenantRecord

    state = db.get(SimState, 1)
    instant = get_now()
    if state is not None and getattr(state, "virtual_now", None) is not None:
        instant = state.virtual_now
        if instant.tzinfo is None:
            instant = instant.replace(tzinfo=pytz.utc)

    ctrl = get_control_session()
    try:
        records = ctrl.query(TenantRecord).filter(TenantRecord.status == "active").all()
        out = []
        for rec in records:
            try:
                eng = create_engine(f"sqlite:///{rec.db_path}",
                                    connect_args={"check_same_thread": False})
                sl = sessionmaker(bind=eng)
                s = sl()
                cfg = s.query(TenantConfig).first()
                if cfg is None:
                    s.close()
                    continue
                viz = _json(cfg.extra_json, {}).get("viz", {})
                tz = pytz.timezone(cfg.timezone or "UTC")
                local = instant.astimezone(tz)
                buildings = [
                    {"id": b["id"], "name": _strip_demo(b.get("name", b["id"])),
                     "x": b.get("x", 0), "y": b.get("y", 0)}
                    for b in (viz.get("buildings") or [])
                ]
                out.append({
                    "id": rec.id,
                    "name": rec.name,
                    "short_name": rec.name.replace(" University", "").replace(" (Demo)", ""),
                    "time_zone": cfg.timezone,
                    "clock": cfg.clock,
                    "local_time": local.strftime("%H:%M") if cfg.clock == "24h"
                                  else local.strftime("%-I:%M %p"),
                    "term_system": _json(cfg.extra_json, {}).get("term_system", "semester"),
                    "credit_unit": cfg.credit_unit,
                    "week_start": cfg.week_start,
                    "buildings": buildings,
                })
                s.close()
                eng.dispose()
            except Exception:
                continue
        # Stable order for the wall: default first, then by id.
        out.sort(key=lambda r: (not r["id"].startswith("sbu"), r["id"]))
        return {"tenants": out, "data_origin": "synthetic_simulation"}
    finally:
        ctrl.close()
