import { Routes, Route, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Home, CalendarDays, CheckSquare, MapPin, MessageSquare, Shield,
  Bell, BookOpen, Wrench, Wifi, ClipboardList, Calendar, LayoutDashboard,
  type LucideIcon,
} from 'lucide-react'
import TodayScreen from '../features/dashboard/TodayScreen'
import PlannerScreen from '../features/planner/PlannerScreen'
import TasksScreen from '../features/tasks/TasksScreen'
import CampusScreen from '../features/campus/CampusScreen'
import AssistantScreen from '../features/assistant/AssistantScreen'
import PrivacyScreen from '../features/privacy/PrivacyScreen'
import InboxScreen from '../features/inbox/InboxScreen'
import EventSpinePage from '../features/events/EventSpinePage'
import FacultyScreen from '../features/faculty/FacultyScreen'
import FacilitiesScreen from '../features/facilities/FacilitiesScreen'
import ITScreen from '../features/it/ITScreen'
import AcadopsScreen from '../features/acadops/AcadopsScreen'
import OrgScreen from '../features/org/OrgScreen'
import TrustQualityScreen from '../features/trust/TrustQualityScreen'
import { Toast, ToastProvider } from '../components/Toast'
import { ConfirmProvider } from '../components/ConfirmModal'
import { BadgesProvider, useBadges } from '../state/badges'
import { DemoBar } from '../components/DemoBar'
import { GlobalHeader, type ThemeChoice } from '../components/GlobalHeader'
import { PresenterKeys } from '../components/PresenterKeys'
import { CaptionStrip } from '../components/CaptionStrip'
import { DemoChromeProvider, useDemoChrome } from '../state/demoChrome'
import { DayOpening } from '../components/DayOpening'
import { useNow } from '../hooks/useNow'
import { useIdentity } from '../hooks/useIdentity'
import { useTenantConfig } from '../hooks/useTenantConfig'
import { usePresenterMode } from '../hooks/usePresenterMode'
import './App.css'

// ── Theme management ─────────────────────────────────────────────────────────

function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice === 'dark') return 'dark'
  if (choice === 'light') return 'light'
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function loadStoredTheme(): ThemeChoice {
  try {
    const s = localStorage.getItem('aurora-theme')
    if (s === 'dark' || s === 'light' || s === 'system') return s
  } catch { /* localStorage unavailable */ }
  return 'system'
}

function saveTheme(choice: ThemeChoice) {
  try { localStorage.setItem('aurora-theme', choice) } catch { /* ignore */ }
}

// ── Nav key → icon mapping ────────────────────────────────────────────────────

const NAV_ICON_MAP: Record<string, LucideIcon> = {
  today:       Home,
  planner:     CalendarDays,
  tasks:       CheckSquare,
  campus:      MapPin,
  assistant:   MessageSquare,
  privacy:     Shield,
  inbox:       Bell,
  faculty:     BookOpen,
  facilities:  Wrench,
  it:          Wifi,
  acadops:     ClipboardList,
  org:         Calendar,
  trust:       LayoutDashboard,
}

const NAV_BADGE_MAP: Record<string, string> = {
  tasks:    'overdueTasks',
  campus:   'unreadAnnouncements',
  inbox:    'overdueTasks',
}

// ── App shell ─────────────────────────────────────────────────────────────────

function AppShell() {
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(loadStoredTheme)
  const [playing, setPlaying] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { badges } = useBadges()
  const { simState } = useNow()
  const demoBarActive = simState?.mode === 'scenario'
  const { on: chromeOn } = useDemoChrome()
  const showDemoBar = demoBarActive && chromeOn
  const { me, personas, currentActor, currentTenant, switchActor } = useIdentity()
  // U2: load tenant config to set timezone + clock for lib/time
  useTenantConfig()

  const togglePlay = useCallback(() => setPlaying(p => !p), [])
  // Stable callbacks keep DemoBar's auto-advance interval from restarting on
  // every App re-render (useNow re-renders the shell twice a second).
  const handleAdvance = useCallback(() => { /* screens poll via useNow */ }, [])
  const handleReset = useCallback(() => { /* screens poll via useNow */ }, [])
  const handleStop = useCallback(() => { /* reserved */ }, [])
  const handleStaffView = useCallback(() => navigate('/campus?tab=operations'), [navigate])

  // Presenter shortcuts (Space/→/1-4/P/T/H/C/?). See the hook for the legend.
  const {
    chromeHidden, captionVisible, legendOpen, toggleLegend, closeLegend,
  } = usePresenterMode({
    personas,
    currentActor,
    switchActor,
    currentTenant,
    scenarioActive: demoBarActive,
    togglePlay,
  })

  // Stop playback when a scenario ends — the bar (and its loop) is gone.
  useEffect(() => {
    if (!demoBarActive) setPlaying(false)
  }, [showDemoBar])

  // Build nav items from me.nav (dynamic, role-aware)
  const navItems = useMemo(() => {
    const rawNav = me?.nav ?? []
    return rawNav.map(item => ({
      to: item.path,
      label: item.label,
      Icon: NAV_ICON_MAP[item.key] ?? Home,
      badgeKey: NAV_BADGE_MAP[item.key] ?? null,
    }))
  }, [me])

  // Apply resolved theme to <html>
  useEffect(() => {
    const resolved = resolveTheme(themeChoice)
    document.documentElement.setAttribute('data-theme', resolved)
    saveTheme(themeChoice)
  }, [themeChoice])

  // Measure the DemoBar (it grows when the Director panel opens) and publish
  // --demo-bar-height.  The global header and the rail offset themselves from
  // --demo-bar-height + --global-header-height, so nothing overlaps.
  useEffect(() => {
    const root = document.documentElement
    if (!showDemoBar) {
      root.style.setProperty('--demo-bar-height', '0px')
      return
    }

    const bar = document.querySelector<HTMLElement>('.demo-bar')
    if (!bar) {
      root.style.setProperty('--demo-bar-height', '44px')
      return
    }

    const sync = () => {
      root.style.setProperty('--demo-bar-height', `${bar.offsetHeight}px`)
    }
    sync()

    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(bar)
    return () => ro.disconnect()
  }, [showDemoBar])

  // React to OS theme changes when choice = 'system'
  useEffect(() => {
    if (themeChoice !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    function onchange() {
      document.documentElement.setAttribute('data-theme', mq.matches ? 'dark' : 'light')
    }
    mq.addEventListener('change', onchange)
    return () => mq.removeEventListener('change', onchange)
  }, [themeChoice])

  // Page title from current route
  const pageTitle = navItems.find(n => n.to === location.pathname)?.label
    ?? (location.pathname === '/privacy' ? 'Privacy'
      : location.pathname === '/inbox' ? 'Inbox'
      : location.pathname === '/trust' ? 'Trust & Quality'
      : location.pathname.startsWith('/events/') ? 'Event Spine'
      : 'Today')

  function getBadge(key: string | null): number {
    if (key === 'overdueTasks') return badges.overdueTasks
    if (key === 'unreadAnnouncements') return badges.unreadAnnouncements
    return 0
  }

  return (
    <div className={`app-layout${chromeHidden ? ' chrome-hidden' : ''}`}>
      <a href="#main-content" className="skip-link">Skip to main content</a>

      {/* ── Demo / Simulation bar (fixed, above the global header) ─────── */}
      {showDemoBar && simState && (
        <DemoBar
          simState={simState}
          playing={playing}
          onPlayingChange={setPlaying}
          onAdvance={handleAdvance}
          onReset={handleReset}
          onStop={handleStop}
          onStaffView={handleStaffView}
        />
      )}

      {/* ── Global demo header — visible at every width ────────────────── */}
      <GlobalHeader
        pageTitle={pageTitle}
        themeChoice={themeChoice}
        onThemeChange={setThemeChoice}
        personas={personas}
        currentActor={currentActor}
        currentTenant={currentTenant}
        onSwitchActor={switchActor}
        simState={simState}
      />

      {/* ── Desktop / tablet left rail ─────────────────────────────────── */}
      <nav className="app-rail" aria-label="Main navigation">
        <div className="rail-brand">
          <span className="rail-brand-name">AURORA</span>
          <span className="rail-brand-sub">Campus Intel</span>
        </div>

        <ul className="rail-nav">
          {navItems.map(({ to, label, Icon, badgeKey }) => {
            const count = getBadge(badgeKey)
            return (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) => `rail-link${isActive ? ' rail-link-active' : ''}`}
                  aria-label={count > 0 ? `${label}, ${count} pending` : label}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="rail-label">{label}</span>
                  {count > 0 && (
                    <span className="nav-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>
                  )}
                </NavLink>
              </li>
            )
          })}
        </ul>

        <div className="rail-bottom">
          <NavLink
            to="/privacy"
            className={({ isActive }) => `rail-link${isActive ? ' rail-link-active' : ''}`}
            aria-label="Privacy"
          >
            <Shield size={18} aria-hidden="true" />
            <span className="rail-label">Privacy</span>
          </NavLink>
        </div>
      </nav>

      {/* ── Main content ───────────────────────────────────────────────── */}
      <main id="main-content" className="app-main" tabIndex={-1}>
        <div className="app-main-inner container">
          <Routes>
            <Route path="/" element={<TodayScreen />} />
            <Route path="/planner" element={<PlannerScreen />} />
            <Route path="/tasks" element={<TasksScreen />} />
            <Route path="/campus" element={<CampusScreen />} />
            <Route path="/assistant" element={<AssistantScreen />} />
            <Route path="/privacy" element={<PrivacyScreen />} />
            <Route path="/inbox" element={<InboxScreen />} />
            <Route path="/events/:id" element={<EventSpinePage />} />
            <Route path="/faculty" element={<FacultyScreen />} />
            <Route path="/facilities" element={<FacilitiesScreen />} />
            <Route path="/it" element={<ITScreen />} />
            <Route path="/acadops" element={<AcadopsScreen />} />
            <Route path="/org" element={<OrgScreen />} />
            <Route path="/trust" element={<TrustQualityScreen />} />
          </Routes>
        </div>
      </main>

      {/* ── Mobile bottom tab bar ──────────────────────────────────────── */}
      <nav className="app-tabbar" aria-label="Main navigation">
        {navItems.map(({ to, label, Icon, badgeKey }) => {
          const count = getBadge(badgeKey)
          return (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `tabbar-item${isActive ? ' tabbar-item-active' : ''}`}
              aria-label={count > 0 ? `${label}, ${count} pending` : label}
            >
              <span className="tabbar-icon-wrap">
                <Icon size={20} aria-hidden="true" />
                {count > 0 && (
                  <span className="nav-badge nav-badge-sm" aria-hidden="true">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </span>
              <span className="tabbar-label">{label}</span>
            </NavLink>
          )
        })}
      </nav>

      {/* ── Presenter aids ─────────────────────────────────────────────── */}
      {!chromeHidden && (
        <PresenterKeys open={legendOpen} onToggle={toggleLegend} onClose={closeLegend} />
      )}
      {captionVisible && <CaptionStrip simState={simState} />}

      {chromeOn && <DayOpening />}
      <Toast />
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <BadgesProvider>
          <DemoChromeProvider>
            <AppShell />
          </DemoChromeProvider>
        </BadgesProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}
