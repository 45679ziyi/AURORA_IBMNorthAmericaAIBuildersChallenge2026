/**
 * usePresenterMode — keyboard shortcuts for a live AURORA demo.
 *
 * Keys (ignored while focus is in an input, textarea, select or contenteditable):
 *   Space      Play / pause the simulation auto-advance (moves the virtual clock)
 *   →          Next signal             (advanceSim({ to_next_signal: true }))
 *   1          Jump to 10:05 — incident
 *   2          Jump to 10:35 — approval
 *   3          Jump to 11:40 — Wi-Fi
 *   4          Jump to 12:15 — conflict
 *   P          Cycle persona          (personas + switchActor)
 *   T          Cycle tenant           (persists, then reloads to flush caches —
 *                                      same behaviour as the TenantSwitcher)
 *   H          Hide / show the control chrome (global header + demo bar)
 *   C          Toggle the caption strip
 *   ?          Toggle the presenter key legend
 *   Escape     Close the legend
 *
 * Advance/jump shortcuts only fire while a scenario is running; in real-time
 * mode there is no virtual clock to move.  Shortcuts never prevent native
 * typing and never trap focus.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  advanceSim, listTenants, setDemoActor, setDemoTenant,
  type PersonaInfo, type TenantSummary,
} from '../api/client'
import { persistDemoActor, persistDemoTenant } from '../lib/demoSession'

/** The four key moments a presenter jumps between (campus wall clock). */
export const KEY_MOMENTS = [
  { key: '1', to: '10:05', minute: 10 * 60 + 5,  label: 'Incident lands — Facilities needs a decision' },
  { key: '2', to: '10:35', minute: 10 * 60 + 35, label: 'Mitigation awaiting approval' },
  { key: '3', to: '11:40', minute: 11 * 60 + 40, label: 'Wi-Fi degradation detected' },
  { key: '4', to: '12:15', minute: 12 * 60 + 15, label: 'Calendar conflict surfaces' },
] as const

const DEFAULT_ACTOR = 'student_alex'

export interface PresenterModeOptions {
  personas: PersonaInfo[]
  currentActor: string
  switchActor: (id: string) => void
  currentTenant: string
  /** True while a simulation scenario is running (virtual clock exists). */
  scenarioActive: boolean
  /** Toggle the DemoBar play state owned by App. */
  togglePlay: () => void
}

export interface PresenterModeState {
  chromeHidden: boolean
  captionVisible: boolean
  legendOpen: boolean
  toggleLegend: () => void
  closeLegend: () => void
}

/** True when the event target is a text-entry surface (never hijack typing). */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable
}

export function usePresenterMode({
  personas, currentActor, switchActor, currentTenant, scenarioActive, togglePlay,
}: PresenterModeOptions): PresenterModeState {
  const [chromeHidden, setChromeHidden] = useState(false)
  const [captionVisible, setCaptionVisible] = useState(false)
  const [legendOpen, setLegendOpen] = useState(false)
  const tenantsRef = useRef<TenantSummary[]>([])

  // Tenant list for the T shortcut (the switcher fetches its own copy).
  useEffect(() => {
    let cancelled = false
    listTenants()
      .then(list => { if (!cancelled) tenantsRef.current = list })
      .catch(() => { /* no tenant cycling if the API is unavailable */ })
    return () => { cancelled = true }
  }, [])

  const advance = useCallback((params: Parameters<typeof advanceSim>[0]) => {
    if (!scenarioActive) return
    void advanceSim(params).catch(() => { /* no scenario running — ignore */ })
  }, [scenarioActive])

  const cyclePersona = useCallback(() => {
    if (personas.length === 0) return
    const idx = personas.findIndex(p => p.id === currentActor)
    const next = personas[(idx + 1) % personas.length]
    if (next && next.id !== currentActor) switchActor(next.id)
  }, [personas, currentActor, switchActor])

  const cycleTenant = useCallback(async () => {
    let list = tenantsRef.current
    if (list.length < 2) {
      list = await listTenants().catch(() => [] as TenantSummary[])
      tenantsRef.current = list
    }
    if (list.length < 2) return
    const idx = list.findIndex(t => t.id === currentTenant)
    const next = list[(idx + 1) % list.length]
    if (!next || next.id === currentTenant) return
    // Match TenantSwitcher: persist, reset to the default persona, reload so
    // every tenant-scoped cache (config, badges, data) refetches.
    setDemoTenant(next.id)
    setDemoActor(DEFAULT_ACTOR)
    persistDemoTenant(next.id)
    persistDemoActor(DEFAULT_ACTOR)
    window.location.reload()
  }, [currentTenant])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      // Escape works even from a text field — it only closes our own overlay.
      if (e.key === 'Escape') {
        setLegendOpen(false)
        return
      }

      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return
      if (e.repeat) return

      const key = e.key

      if (key === ' ' || key === 'Spacebar') {
        if (!scenarioActive) return
        e.preventDefault()
        togglePlay()
        return
      }

      if (key === 'ArrowRight') {
        if (!scenarioActive) return
        e.preventDefault()
        advance({ to_next_signal: true })
        return
      }

      const moment = KEY_MOMENTS.find(m => m.key === key)
      if (moment) {
        if (!scenarioActive) return
        e.preventDefault()
        advance({ to: moment.to })
        return
      }

      const upper = key.toUpperCase()
      if (upper === 'P') { e.preventDefault(); cyclePersona(); return }
      if (upper === 'T') { e.preventDefault(); void cycleTenant(); return }
      if (upper === 'H') { e.preventDefault(); setChromeHidden(v => !v); return }
      if (upper === 'C') { e.preventDefault(); setCaptionVisible(v => !v); return }
      if (key === '?') { e.preventDefault(); setLegendOpen(v => !v); return }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [scenarioActive, togglePlay, advance, cyclePersona, cycleTenant])

  const toggleLegend = useCallback(() => setLegendOpen(v => !v), [])
  const closeLegend = useCallback(() => setLegendOpen(false), [])

  return { chromeHidden, captionVisible, legendOpen, toggleLegend, closeLegend }
}
