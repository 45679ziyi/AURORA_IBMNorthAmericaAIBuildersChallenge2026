/**
 * demoChrome — a temporary switch that hides elements that exist only for the
 * demo: the simulation bar, demo persona controls/chips, SIMULATION badges,
 * presenter hints, the opening overlay, demo-data chips and the Start-the-day
 * button.
 *
 * It deliberately does NOT hide functional product chrome (navigation, inbox,
 * theme, tenant switcher) or the explanatory "acknowledgments are simulated"
 * notes, so a clean frame is still honest.
 *
 * Persisted in sessionStorage so a reload keeps the chosen frame; a new tab
 * starts with demo elements ON.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

const KEY = 'aurora-demo-elements'

interface DemoChromeState {
  /** true = show demo-only elements (default), false = clean view. */
  on: boolean
  setOn: (value: boolean) => void
  toggle: () => void
}

const DemoChromeContext = createContext<DemoChromeState | null>(null)

function readInitial(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function DemoChromeProvider({ children }: { children: ReactNode }) {
  const [on, setOnState] = useState<boolean>(readInitial)

  // useLayoutEffect: apply the attribute before paint so a persisted clean
  // view does not flash the demo chrome for one frame.
  useLayoutEffect(() => {
    try { sessionStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* ignore */ }
    document.documentElement.setAttribute('data-demo-elements', on ? 'on' : 'off')
  }, [on])

  const setOn = useCallback((value: boolean) => setOnState(value), [])
  const toggle = useCallback(() => setOnState(prev => !prev), [])
  const value = useMemo(() => ({ on, setOn, toggle }), [on, setOn, toggle])

  return <DemoChromeContext.Provider value={value}>{children}</DemoChromeContext.Provider>
}

export function useDemoChrome(): DemoChromeState {
  const ctx = useContext(DemoChromeContext)
  if (ctx === null) {
    // Safe fallback for isolated component tests/stories: always show chrome.
    return { on: true, setOn: () => {}, toggle: () => {} }
  }
  return ctx
}
