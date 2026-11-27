/**
 * TenantSwitcher — lists active tenants and lets the user switch.
 *
 * Clicking a different tenant:
 *   1. Updates the X-Demo-Tenant header (via setDemoTenant)
 *   2. Persists the choice in sessionStorage (aurora-demo-tenant) and resets
 *      the persona to the tenant's default actor
 *   3. Reloads the page so all caches clear and config re-fetches
 */
import { useState, useEffect, useRef } from 'react'
import { Building2, Check, ChevronDown } from 'lucide-react'
import { listTenants, getDemoTenant, type TenantSummary } from '../api/client'
import { switchDemoTenant } from '../lib/switchTenant'
import './TenantSwitcher.css'

const DEFAULT_ACTOR = 'student_alex'

export function TenantSwitcher() {
  const [tenants, setTenants] = useState<TenantSummary[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const current = getDemoTenant()

  useEffect(() => {
    listTenants()
      .then(setTenants)
      .catch(() => { /* not fatal — switcher stays hidden */ })
  }, [])

  // Close dropdown on outside click or Escape
  useEffect(() => {
    if (!open) return
    function close(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (tenants.length <= 1) return null

  const currentTenant = tenants.find(t => t.id === current) ?? tenants[0]

  function switchTo(id: string) {
    if (id === current) { setOpen(false); return }
    setOpen(false)
    void switchDemoTenant(id, DEFAULT_ACTOR)
  }

  return (
    <div className="tenant-switcher" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-ghost btn-sm tenant-switcher-btn"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Current tenant: ${currentTenant?.name ?? current}. Switch tenant.`}
        title="Switch tenant"
      >
        <Building2 size={14} aria-hidden="true" />
        <span className="tenant-switcher-label">{currentTenant?.name ?? current}</span>
        <ChevronDown size={12} aria-hidden="true" className={open ? 'tenant-chevron-open' : ''} />
      </button>

      {open && (
        <ul className="tenant-switcher-menu" role="listbox" aria-label="Select tenant">
          {tenants.map(t => {
            const selected = t.id === current
            return (
              <li key={t.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`tenant-switcher-item${selected ? ' tenant-switcher-item-active' : ''}`}
                  onClick={() => { void switchTo(t.id) }}
                >
                  <span className="tenant-switcher-item-name">
                    {t.name}
                    {t.is_default && <span className="tenant-switcher-default"> (default)</span>}
                  </span>
                  {selected && <Check size={13} aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
