/**
 * CaptionStrip — optional one-line caption for the current demo moment.
 *
 * Off by default; presenter mode toggles it with `C`.  Shows the virtual day
 * and which of the four key moments has most recently been reached, so a
 * recording always makes sense even with the chrome hidden.
 */
import type { SimState } from '../api/client'
import { KEY_MOMENTS } from '../hooks/usePresenterMode'
import { formatDay, formatTime, minutesIntoDay } from '../lib/time'
import './CaptionStrip.css'

interface Props {
  simState: SimState | null
}

function captionFor(simState: SimState | null): { live: boolean; text: string } {
  if (!simState || simState.mode !== 'scenario' || !simState.virtual_now) {
    return { live: false, text: 'Real time — start a scenario to follow the virtual campus day' }
  }

  const iso = simState.virtual_now
  const minutes = minutesIntoDay(iso)
  const reached = [...KEY_MOMENTS].reverse().find(m => minutes >= m.minute)
  const moment = reached?.label ?? 'Day begins — five campus systems start streaming signals'

  return {
    live: true,
    text: `${formatDay(iso)} · ${formatTime(iso)} — ${moment}`,
  }
}

export function CaptionStrip({ simState }: Props) {
  const { live, text } = captionFor(simState)

  return (
    <div
      className={`caption-strip demo-only${live ? ' caption-strip-live' : ''}`}
      role="note"
      aria-label="Current demo moment"
    >
      <span className="caption-strip-dot" aria-hidden="true" />
      <span className="caption-strip-text">{text}</span>
    </div>
  )
}
