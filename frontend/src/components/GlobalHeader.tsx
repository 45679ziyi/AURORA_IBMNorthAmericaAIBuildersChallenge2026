/**
 * GlobalHeader — always-visible demo control strip.
 *
 * Rendered once in App above the rail/main at every width.  It owns the
 * tenant switcher, persona switcher (+ explicit "not authentication" chip),
 * InboxBell, theme control and the demo clock, so a desktop judge sees the
 * demo context without opening devtools or shrinking the window.
 *
 * Layout contract: this component measures itself and publishes
 * `--global-header-height` on :root.  App offsets the rail and main content
 * with `--demo-bar-height + --global-header-height`, so nothing overlaps the
 * fixed demo bar above it.
 *
 * Below 900px the controls collapse into one "Demo controls" button with an
 * expanding panel, keeping everything reachable at 390px.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Monitor, Sun, Moon, Shield, ChevronDown, SlidersHorizontal, Eye, EyeOff } from 'lucide-react'
import type { PersonaInfo, SimState } from '../api/client'
import { startScenario } from '../api/client'
import { PersonaSwitcher } from './PersonaSwitcher'
import { TenantSwitcher } from './TenantSwitcher'
import { InboxBell } from '../features/inbox/InboxBell'
import { formatDay, formatTime } from '../lib/time'
import { useDemoChrome } from '../state/demoChrome'
import './GlobalHeader.css'

export type ThemeChoice = 'system' | 'light' | 'dark'

const COMPACT_QUERY = '(max-width: 899px)'
const DEMO_CHIP_TEXT = 'DEMO PERSONA, NOT AUTHENTICATION'

interface ThemeControlProps {
  choice: ThemeChoice
  onChange: (choice: ThemeChoice) => void
}

function ThemeControl({ choice, onChange }: ThemeControlProps) {
  const opts: { value: ThemeChoice; Icon: typeof Monitor; label: string }[] = [
    { value: 'system', Icon: Monitor, label: 'System theme' },
    { value: 'light',  Icon: Sun,     label: 'Light theme'  },
    { value: 'dark',   Icon: Moon,    label: 'Dark theme'   },
  ]
  return (
    <div className="theme-control" role="group" aria-label="Theme">
      {opts.map(({ value, Icon, label }) => (
        <button
          key={value}
          type="button"
          className={`theme-btn${choice === value ? ' theme-btn-active' : ''}`}
          onClick={() => onChange(value)}
          aria-label={label}
          aria-pressed={choice === value}
          title={label}
        >
          <Icon size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

/** Tracks a media query with a live matchMedia listener. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    try { return window.matchMedia(query).matches } catch { return false }
  })

  useEffect(() => {
    try {
      const mq = window.matchMedia(query)
      const onChange = () => setMatches(mq.matches)
      onChange()
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    } catch {
      return undefined
    }
  }, [query])

  return matches
}

export interface GlobalHeaderProps {
  pageTitle: string
  themeChoice: ThemeChoice
  onThemeChange: (choice: ThemeChoice) => void
  personas: PersonaInfo[]
  currentActor: string
  currentTenant: string
  onSwitchActor: (id: string) => void
  simState: SimState | null
}

export function GlobalHeader({
  pageTitle, themeChoice, onThemeChange,
  personas, currentActor, currentTenant, onSwitchActor, simState,
}: GlobalHeaderProps) {
  const navigate = useNavigate()
  const { on: chromeOn, toggle: toggleChrome } = useDemoChrome()
  const compact = useMediaQuery(COMPACT_QUERY)
  const [panelOpen, setPanelOpen] = useState(false)
  const [startingDay, setStartingDay] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  const clock = simState?.mode === 'scenario' && simState.virtual_now
    ? {
        day: formatDay(simState.virtual_now),
        time: formatTime(simState.virtual_now),
        iso: simState.virtual_now,
      }
    : null

  // Publish our height for the app shell offset.
  const syncHeight = useCallback(() => {
    const el = headerRef.current
    if (!el) return
    const height = Math.round(el.getBoundingClientRect().height)
    document.documentElement.style.setProperty('--global-header-height', `${height}px`)
  }, [])

  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    syncHeight()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', syncHeight)
      return () => window.removeEventListener('resize', syncHeight)
    }
    const ro = new ResizeObserver(syncHeight)
    ro.observe(el)
    return () => ro.disconnect()
  }, [syncHeight])

  // Panel height changes are picked up by the ResizeObserver above, but keep a
  // direct sync for the compact switch (new DOM before RO fires).
  useEffect(() => { syncHeight() }, [syncHeight, compact, panelOpen])

  // Desktop reset: never leave the mobile panel mounted-but-invisible.
  useEffect(() => {
    if (!compact) setPanelOpen(false)
  }, [compact])

  // Escape closes the panel and returns focus to its trigger; outside click too.
  useEffect(() => {
    if (!panelOpen) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      // If a switcher dropdown inside the panel is open, let it consume this
      // Escape first; the next Escape closes the panel.
      if (headerRef.current?.querySelector('.persona-dropdown, .tenant-switcher-menu')) return
      setPanelOpen(false)
      toggleRef.current?.focus()
    }
    function onPointerDown(e: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setPanelOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [panelOpen])

  const closePanel = useCallback(() => setPanelOpen(false), [])

  const openInbox = useCallback(() => {
    closePanel()
    navigate('/inbox')
  }, [closePanel, navigate])

  const openPrivacy = useCallback(() => {
    closePanel()
    navigate('/privacy')
  }, [closePanel, navigate])

  const scenarioActive = simState?.mode === 'scenario'

  async function handleStartDay() {
    if (startingDay) return
    setStartingDay(true)
    try {
      await startScenario('connected_campus_day')
      // Reload so every polling hook picks up the virtual clock immediately.
      window.location.reload()
    } catch {
      setStartingDay(false)
    }
  }

  return (
    <header className="global-header" role="banner" ref={headerRef}>
      <div className="gh-row">
        <Link to="/" className="gh-brand" onClick={closePanel} aria-label="AURORA home">
          <span className="gh-brand-name">AURORA</span>
          <span className="gh-brand-sub">Campus Intel</span>
        </Link>

        <span className="gh-page-title">{pageTitle}</span>

        {!compact && (
          <>
            <span className="gh-spacer" />
            <div className="gh-controls">
              {clock && (
                <span className="gh-clock demo-only" aria-label={`Simulation time ${clock.day} ${clock.time}`}>
                  <span className="gh-clock-dot" aria-hidden="true" />
                  <span className="gh-clock-day">{clock.day}</span>
                  <time dateTime={clock.iso}>{clock.time}</time>
                </span>
              )}
              {!scenarioActive && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm gh-start-day demo-only"
                  onClick={handleStartDay}
                  disabled={startingDay}
                  title="Start the Connected Campus Day simulation"
                >
                  {startingDay ? 'Starting…' : 'Start the day'}
                </button>
              )}
              <TenantSwitcher key={`tenant-${currentTenant}`} />
              <span className="gh-persona demo-only">
                {personas.length > 0 && (
                  <PersonaSwitcher
                    personas={personas}
                    currentActor={currentActor}
                    onSwitch={onSwitchActor}
                  />
                )}
                <span className="gh-demo-chip" title="Demo persona — not authentication">
                  {DEMO_CHIP_TEXT}
                </span>
              </span>
              <InboxBell onClick={openInbox} />
              <button
                type="button"
                className="btn btn-ghost btn-sm gh-demo-toggle"
                onClick={toggleChrome}
                aria-pressed={chromeOn}
                aria-label={chromeOn ? 'Hide demo-only elements' : 'Show demo-only elements'}
                title={chromeOn ? 'Hide demo-only elements (clean view)' : 'Show demo-only elements'}
              >
                {chromeOn ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
                <span className="gh-demo-toggle-label">{chromeOn ? 'Demo elements' : 'Clean view'}</span>
              </button>
              <ThemeControl choice={themeChoice} onChange={onThemeChange} />
            </div>
          </>
        )}

        {compact && (
          <div className="gh-compact">
            {clock && (
              <span className="gh-clock gh-clock-sm demo-only" aria-label={`Simulation time ${clock.time}`}>
                <span className="gh-clock-dot" aria-hidden="true" />
                <time dateTime={clock.iso}>{clock.time}</time>
              </span>
            )}
            <button
              ref={toggleRef}
              type="button"
              className="gh-toggle"
              onClick={() => setPanelOpen(o => !o)}
              aria-expanded={panelOpen}
              aria-controls="gh-demo-panel"
              aria-label={panelOpen ? 'Close demo controls' : 'Open demo controls'}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>Demo controls</span>
              <ChevronDown
                size={13}
                aria-hidden="true"
                className={`gh-chevron${panelOpen ? ' gh-chevron-open' : ''}`}
              />
            </button>
          </div>
        )}
      </div>

      {compact && panelOpen && (
        <div id="gh-demo-panel" className="gh-panel">
          {clock && (
            <div className="gh-panel-clock">
              <span className="gh-clock-dot" aria-hidden="true" />
              <span className="gh-clock-day">{clock.day}</span>
              <time dateTime={clock.iso}>{clock.time}</time>
              <span className="gh-panel-clock-note">simulation time</span>
            </div>
          )}

          {!scenarioActive && (
            <div className="gh-panel-row">
              <button
                type="button"
                className="btn btn-primary btn-sm demo-only"
                onClick={handleStartDay}
                disabled={startingDay}
              >
                {startingDay ? 'Starting…' : 'Start the day'}
              </button>
            </div>
          )}

          <div className="gh-panel-row">
            <TenantSwitcher key={`tenant-panel-${currentTenant}`} />
          </div>

          <div className="gh-panel-persona demo-only">
            {personas.length > 0 && (
              <PersonaSwitcher
                personas={personas}
                currentActor={currentActor}
                onSwitch={onSwitchActor}
              />
            )}
            <span className="gh-demo-chip">{DEMO_CHIP_TEXT}</span>
          </div>

          <div className="gh-panel-row gh-panel-actions">
            <InboxBell onClick={openInbox} />
            <button
              type="button"
              className="btn btn-ghost btn-sm gh-demo-toggle"
              onClick={toggleChrome}
              aria-pressed={chromeOn}
              aria-label={chromeOn ? 'Hide demo-only elements' : 'Show demo-only elements'}
            >
              {chromeOn ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
              <span>{chromeOn ? 'Hide demo' : 'Show demo'}</span>
            </button>
            <ThemeControl choice={themeChoice} onChange={onThemeChange} />
            <button type="button" className="btn btn-ghost btn-sm gh-panel-link" onClick={openPrivacy}>
              <Shield size={14} aria-hidden="true" /> Privacy
            </button>
          </div>
        </div>
      )}
    </header>
  )
}
