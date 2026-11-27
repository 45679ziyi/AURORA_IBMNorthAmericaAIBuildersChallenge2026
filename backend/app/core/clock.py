"""
Central "now" for all backend code.
- In real mode: returns datetime.now(timezone.utc)
- In scenario mode: returns the virtual time for the current tenant (when the
  request carries one) or the legacy process-global clock.

Call get_now() everywhere; never call datetime.now() outside this module.
"""
from __future__ import annotations

from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Optional

_virtual_now: Optional[datetime] = None

# One clock per tenant. The contextvar is set by TenantMiddleware for each
# request; scripts and tests without a tenant keep using the global clock.
_current_tenant: ContextVar[Optional[str]] = ContextVar("aurora_current_tenant", default=None)
_tenant_nows: dict[str, datetime] = {}


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def get_now() -> datetime:
    tenant_id = _current_tenant.get()
    if tenant_id:
        tenant_dt = _aware(_tenant_nows.get(tenant_id))
        if tenant_dt is not None:
            return tenant_dt
    global_dt = _aware(_virtual_now)
    if global_dt is not None:
        return global_dt
    return datetime.now(timezone.utc)


def set_virtual_now(dt: Optional[datetime]) -> None:
    """Set the legacy process-global clock (kept for scripts/tests)."""
    global _virtual_now
    _virtual_now = _aware(dt)


def set_tenant_virtual_now(tenant_id: str, dt: Optional[datetime]) -> None:
    """Set (or clear) one tenant's virtual clock."""
    if dt is None:
        _tenant_nows.pop(tenant_id, None)
    else:
        _tenant_nows[tenant_id] = _aware(dt)  # type: ignore[assignment]


def tenant_virtual_now(tenant_id: str) -> Optional[datetime]:
    return _aware(_tenant_nows.get(tenant_id))


def set_current_tenant(tenant_id: Optional[str]) -> None:
    _current_tenant.set(tenant_id)


def is_scenario_mode() -> bool:
    tenant_id = _current_tenant.get()
    if tenant_id and _tenant_nows.get(tenant_id) is not None:
        return True
    return _virtual_now is not None
