"""Visual projection endpoints (showpiece) — GET /viz/*.

Every route is computed server-side for the current actor and tenant.  No names
or exact small counts that the actor may not see ever leave the server; see
``app/services/campus/viz.py`` for the projection rules.
"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.tenancy import ActorContext, resolve_actor
from app.db.session import get_db
from app.services.authz import authorize
from app.services.campus import viz as viz_service

router = APIRouter()


def _day(db: Session, at: Optional[str]):
    try:
        return viz_service.load_day(db, at=at)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail={
            "reason_code": "TENANT_NOT_READY",
            "message": str(exc),
        }) from exc


@router.get("/flow")
def get_flow(
    at: Optional[str] = Query(default=None, description="HH:MM projection override (screenshots)"),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={
            "reason_code": "VIZ_ACCESS_DENIED",
            "message": "This role may not read campus incident projections.",
        })
    return viz_service.flow(_day(db, at))


@router.get("/map")
def get_map(
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={"reason_code": "VIZ_ACCESS_DENIED",
                                                     "message": "Not authorized."})
    return viz_service.map_view(_day(db, at))


@router.get("/spine/{event_id}")
def get_spine(
    event_id: str,
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={"reason_code": "VIZ_ACCESS_DENIED",
                                                     "message": "Not authorized."})
    return viz_service.spine(_day(db, at), event_id, actor)


@router.get("/impact/{event_id}")
def get_impact(
    event_id: str,
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={"reason_code": "VIZ_ACCESS_DENIED",
                                                     "message": "Not authorized."})
    return viz_service.impact(_day(db, at), event_id)


@router.get("/reach/{event_id}")
def get_reach(
    event_id: str,
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={"reason_code": "VIZ_ACCESS_DENIED",
                                                     "message": "Not authorized."})
    return viz_service.reach(_day(db, at), event_id, actor)


@router.get("/day")
def get_day(
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """The student's day as lanes: classes, automatic blocks, fair, deadline."""
    # The day timeline is a student projection; staff roles get an explained
    # empty view rather than another role's personal schedule.
    if actor.role != "student":
        raise HTTPException(status_code=403, detail={
            "reason_code": "PERSONAL_DATA_STUDENT_ONLY",
            "message": "The day timeline is a student projection. Switch to a student persona.",
        })
    return viz_service.day_view(_day(db, at))


@router.get("/faculty")
def get_faculty_overview(
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if actor.role not in ("faculty", "academic_ops"):
        raise HTTPException(status_code=403, detail={
            "reason_code": "FACULTY_SCOPE_DENIED",
            "message": "The course workspace is for faculty and academic operations.",
        })
    return viz_service.faculty_overview(_day(db, at), actor)


@router.get("/heatmap")
def get_heatmap(
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if actor.role not in ("facilities", "it", "academic_ops"):
        raise HTTPException(status_code=403, detail={
            "reason_code": "OPS_SCOPE_DENIED",
            "message": "The operations heatmap is for facilities, IT and academic operations.",
        })
    return viz_service.heatmap(_day(db, at))


@router.get("/why/{event_id}")
def get_why(
    event_id: str,
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    return viz_service.why_path(_day(db, at), event_id, actor)


@router.get("/verify/{event_id}")
def get_verify(
    event_id: str,
    at: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    if actor.role not in ("facilities", "it", "academic_ops", "faculty"):
        raise HTTPException(status_code=403, detail={
            "reason_code": "VERIFY_SCOPE_DENIED",
            "message": "The verification diff is a staff quality view.",
        })
    return viz_service.verification_diff(_day(db, at), event_id)


@router.get("/portability")
def get_portability(
    db: Session = Depends(get_db),
    actor: ActorContext = Depends(resolve_actor),
):
    """Four universities side by side — config only, no tenant data."""
    if not authorize(actor, "read:incident"):
        raise HTTPException(status_code=403, detail={"reason_code": "VIZ_ACCESS_DENIED",
                                                     "message": "Not authorized."})
    return viz_service.portability(db)
