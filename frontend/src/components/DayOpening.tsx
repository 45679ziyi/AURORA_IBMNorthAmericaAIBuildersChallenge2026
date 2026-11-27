/**
 * DayOpening — the once-per-session "day begins" opening overlay.
 *
 * Choreography (~6.5s):
 *   gather   five campus system tiles orbit the student
 *   merge    the tiles flow into one AURORA ring
 *   outcomes three outcomes appear: Needs a decision / Handled / Filtered
 *   leaving  the whole overlay fades out
 *
 * It auto-dismisses, is skippable via the Skip button or Escape, records
 * `aurora-opening-seen` in sessionStorage and never renders again this session.
 *
 * Under `prefers-reduced-motion` it shows the final state (ring + outcomes)
 * with a static highlight and dismisses after a short beat — no long animation.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { GraduationCap, SkipForward } from 'lucide-react'
import { hasSeenOpening, markOpeningSeen } from '../lib/demoSession'
import './DayOpening.css'

const TILES = ['SOLAR', 'Brightspace', 'Events', 'Library', 'Facilities'] as const

const OUTCOMES = [
  { key: 'decision', label: 'Needs a decision' },
  { key: 'handled',  label: 'Handled' },
  { key: 'filtered', label: 'Filtered' },
] as const

type Phase = 'gather' | 'merge' | 'outcomes' | 'leaving'

const STEPS: Array<{ at: number; phase: Phase }> = [
  { at: 2400, phase: 'merge' },
  { at: 4300, phase: 'outcomes' },
  { at: 5900, phase: 'leaving' },
]
const DISMISS_AT = 6500
const REDUCED_DISMISS_AT = 1800

const COPY: Record<Phase, string> = {
  gather:   'Five campus systems. One student day.',
  merge:    'Every signal flows into one AURORA ring.',
  outcomes: 'Decisions made, work handled, noise filtered out.',
  leaving:  'Decisions made, work handled, noise filtered out.',
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

interface Props {
  onDone?: () => void
}

export function DayOpening({ onDone }: Props) {
  const [visible, setVisible] = useState(() => !hasSeenOpening())
  const [reduced] = useState<boolean>(prefersReducedMotion)
  const [phase, setPhase] = useState<Phase>(() => (prefersReducedMotion() ? 'outcomes' : 'gather'))
  const skipRef = useRef<HTMLButtonElement>(null)
  const dismissedRef = useRef(false)

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return
    dismissedRef.current = true
    markOpeningSeen()
    setVisible(false)
    onDone?.()
  }, [onDone])

  // Timeline.  Timers are cleared on unmount so a StrictMode remount cannot
  // leave a stale dismissal behind.
  useEffect(() => {
    if (!visible) return
    const timers: number[] = []

    if (reduced) {
      timers.push(window.setTimeout(dismiss, REDUCED_DISMISS_AT))
    } else {
      for (const step of STEPS) {
        timers.push(window.setTimeout(() => setPhase(step.phase), step.at))
      }
      timers.push(window.setTimeout(dismiss, DISMISS_AT))
    }

    return () => {
      for (const id of timers) window.clearTimeout(id)
    }
  }, [visible, reduced, dismiss])

  // Skip affordance: focus it and close on Escape.  Focus is not trapped.
  useEffect(() => {
    if (!visible) return
    skipRef.current?.focus()

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') dismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [visible, dismiss])

  if (!visible) return null

  return (
    <div
      className={`day-opening day-opening--${phase}${reduced ? ' day-opening--reduced' : ''}`}
      role="dialog"
      aria-label="AURORA: the campus day begins"
    >
      <button
        ref={skipRef}
        type="button"
        className="btn btn-ghost btn-sm do-skip"
        onClick={dismiss}
      >
        Skip <SkipForward size={14} aria-hidden="true" />
      </button>

      <div className="day-opening-inner">
        <div className="day-opening-stage" aria-hidden="true">
          <div className="do-ring" />
          <div className="do-ring-core" />

          <div className="do-student">
            <GraduationCap size={30} aria-hidden="true" />
          </div>

          <ul className="do-tiles">
            {TILES.map((tile, i) => (
              <li key={tile} className={`do-tile do-tile-${i + 1}`}>{tile}</li>
            ))}
          </ul>

          <ul className="do-outcomes">
            {OUTCOMES.map(outcome => (
              <li key={outcome.key} className={`do-outcome do-outcome-${outcome.key}`}>
                {outcome.label}
              </li>
            ))}
          </ul>

          <span className="do-brand">AURORA</span>
        </div>

        <div className="day-opening-copy">
          <p className="do-line">{COPY[phase]}</p>
          <p className="do-sub">Five signals in. One decision out. This is the AURORA campus day.</p>
        </div>
      </div>
    </div>
  )
}
