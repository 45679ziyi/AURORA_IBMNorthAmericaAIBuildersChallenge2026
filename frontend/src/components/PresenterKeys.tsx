/**
 * PresenterKeys — the "Press ? for presenter keys" hint and its legend.
 *
 * The legend is a non-modal popover: it never traps focus, closes on Escape,
 * and can be dismissed with its own close button or a click outside it.
 */
import { useEffect, useRef } from 'react'
import { X, Keyboard } from 'lucide-react'
import './PresenterKeys.css'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
}

const KEYS: Array<[string, string]> = [
  ['Space', 'Play / pause the simulation'],
  ['→', 'Next signal'],
  ['1 – 4', 'Jump: incident · approval · Wi-Fi · conflict'],
  ['P', 'Cycle persona'],
  ['T', 'Cycle tenant (reloads)'],
  ['H', 'Hide / show header + demo bar'],
  ['C', 'Caption strip'],
  ['?', 'This key list'],
  ['Esc', 'Close this list'],
]

export function PresenterKeys({ open, onToggle, onClose }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open, onClose])

  return (
    <div className="presenter-keys demo-only" ref={wrapRef}>
      {open && (
        <div id="presenter-legend" className="presenter-legend" role="dialog" aria-label="Presenter keys">
          <div className="presenter-legend-head">
            <span className="presenter-legend-title">
              <Keyboard size={14} aria-hidden="true" /> Presenter keys
            </span>
            <button
              type="button"
              className="presenter-legend-close"
              onClick={onClose}
              aria-label="Close presenter keys"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <dl className="presenter-legend-list">
            {KEYS.map(([key, description]) => (
              <div className="presenter-legend-row" key={key}>
                <dt><kbd>{key}</kbd></dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <button
        type="button"
        className="presenter-hint"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="presenter-legend"
      >
        Press <kbd>?</kbd> for presenter keys
      </button>
    </div>
  )
}
