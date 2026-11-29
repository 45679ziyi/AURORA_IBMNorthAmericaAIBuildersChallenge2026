/**
 * PersonaSwitcher — U1 component.
 *
 * Shows the current actor's name with a "DEMO PERSONA, NOT AUTHENTICATION"
 * chip and a dropdown to switch personas.
 */
import { useState, useRef, useEffect } from 'react'
import { ChevronDown, User } from 'lucide-react'
import type { PersonaInfo } from '../api/client'
import './PersonaSwitcher.css'

interface Props {
  personas: PersonaInfo[]
  currentActor: string
  onSwitch: (id: string) => void
}

const ROLE_LABELS: Record<string, string> = {
  student:       'Student',
  faculty:       'Faculty',
  facilities:    'Facilities',
  it:            'IT',
  academic_ops:  'Academic Ops',
  org_organizer: 'Org',
}

export function PersonaSwitcher({ personas, currentActor, onSwitch }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const current = personas.find(p => p.id === currentActor)
  const displayName = current?.display_name ?? currentActor

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Group personas by role
  const byRole = personas.reduce<Record<string, PersonaInfo[]>>((acc, p) => {
    (acc[p.role] = acc[p.role] || []).push(p)
    return acc
  }, {})

  return (
    <div className="persona-switcher" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="persona-btn"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Current persona: ${displayName}. Click to switch.`}
      >
        <User size={13} aria-hidden="true" />
        <span className="persona-name">{displayName}</span>
        <ChevronDown size={11} aria-hidden="true" className={open ? 'chevron-open' : ''} />
      </button>

      {open && (
        <div className="persona-dropdown">
          {/* NOT AUTHENTICATION disclaimer */}
          <div className="persona-disclaimer demo-only" aria-live="polite">
            DEMO PERSONA, NOT AUTHENTICATION
          </div>

          <div role="listbox" aria-label="Switch persona">
            {Object.entries(byRole).map(([role, list]) => {
              const roleLabel = ROLE_LABELS[role] ?? role
              return (
                <div key={role} className="persona-group" role="group" aria-label={roleLabel}>
                  <div className="persona-group-label" aria-hidden="true">{roleLabel}</div>
                  {list.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={p.id === currentActor}
                      className={`persona-option${p.id === currentActor ? ' persona-option-active' : ''}`}
                      onClick={() => { onSwitch(p.id); setOpen(false) }}
                    >
                      {p.display_name}
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
