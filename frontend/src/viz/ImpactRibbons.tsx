/**
 * ImpactRibbons — Sankey-style impact flow: incident → sections → outcomes.
 *
 * Column and ribbon heights are proportional to headcount from
 * GET /viz/impact/{eventId}; the API's outcome colour drives the tones (the
 * moved section turns green once its outcome is applied).
 */
import { useNow } from '../hooks/useNow'
import { getDemoActor, getDemoTenant } from '../api/client'
import { getVizImpact, useViz } from './vizApi'
import type { ImpactData } from './types'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import { ribbonPath } from './geometry'
import './ImpactRibbons.css'

// ── Geometry constants (viewBox units) ───────────────────────────────────────
// Extra width on the left keeps the incident label off the SVG edge on wide
// layouts; the columns shift right by the same amount so the gutters hold.
const VW = 480
const VH = 268
const TOP = 54
const FLOW_H = 190
const GAP = 12
const COL_W = 14
const LEFT_X = 110
const MID_X = 216
const RIGHT_X = 320

type Tone = 'red' | 'amber' | 'violet' | 'dawn' | 'green' | 'blue' | 'muted'

const TONES: Tone[] = ['red', 'amber', 'violet', 'dawn', 'green', 'blue', 'muted']

function tone(value: string): Tone {
  const key = (value || '').toLowerCase()
  return (TONES as string[]).includes(key) ? key as Tone : 'amber'
}

function truncate(text: string, maxWidth: number, fontSize: number): string {
  const perChar = fontSize * 0.56
  const maxChars = Math.max(1, Math.floor(maxWidth / perChar))
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

function stateText(state: string): string {
  if (state === 'in_session') return 'in session'
  if (state === 'later') return 'later today'
  return state.replace(/_/g, ' ')
}

interface Slot {
  key: string
  y: number
  h: number
}

/** Stack one column; total height is exactly FLOW_H (gaps included). */
function stackColumn(items: { key: string; headcount: number }[]): Slot[] {
  if (items.length === 0) return []
  const sum = items.reduce((acc, item) => acc + item.headcount, 0) || 1
  const available = Math.max(4, FLOW_H - GAP * (items.length - 1))
  const slots: Slot[] = []
  let y = TOP
  for (const item of items) {
    const h = Math.max(2, available * (item.headcount / sum))
    slots.push({ key: item.key, y, h })
    y += h + GAP
  }
  return slots
}

// ── Main component ───────────────────────────────────────────────────────────

export interface ImpactRibbonsProps {
  eventId: string
  className?: string
}

export function ImpactRibbons({ eventId, className }: ImpactRibbonsProps) {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? ''}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(() => getVizImpact(eventId), refreshKey)

  const sectionSlots = data
    ? stackColumn(data.sections.map(section => ({ key: section.key, headcount: section.headcount })))
    : []
  const outcomeSlots = data
    ? stackColumn(data.outcomes.map(outcome => ({ key: outcome.key, headcount: outcome.headcount })))
    : []
  const slotByKey = (slots: Slot[], key: string) => slots.find(slot => slot.key === key)

  const ariaLabel = data
    ? [
        `Impact flow for ${data.incident.room} in building ${data.incident.building}, state ${data.incident.state}.`,
        `${data.total} students in total.`,
        data.sections.length
          ? `Sections: ${data.sections.map(s => `${s.code}, ${s.headcount} students, ${stateText(s.state)}`).join('; ')}.`
          : null,
        data.outcomes.length
          ? `Outcomes: ${data.outcomes.map(o => `${o.label}, ${o.headcount} students, ${o.state}`).join('; ')}.`
          : null,
        data.note,
      ].filter(Boolean).join(' ')
    : 'Impact flow'

  const table: VizTable | undefined = data
    ? {
        caption: `${data.note} Incidence ${data.incident.room}; ${data.total} students in total.`,
        columns: ['Stage', 'Name', 'Headcount', 'State'],
        rows: [
          ['Incident', `${data.incident.room} (${data.incident.building})`, data.total, data.incident.state],
          ...data.sections.map(section => ['Section', section.code, section.headcount, stateText(section.state)] as (string | number)[]),
          ...data.outcomes.map(outcome => ['Outcome', `${outcome.label} — ${outcome.detail}`, outcome.headcount, outcome.state] as (string | number)[]),
        ],
      }
    : undefined

  return (
    <VizFrame
      className={`impact-ribbons${className ? ` ${className}` : ''}`}
      title="Impact"
      tag="who is affected"
      ariaLabel={ariaLabel}
      table={table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
    >
      {data && (
        <>
          <div className="impact-svg-wrap">
            <svg
              className="viz-svg impact-svg"
              viewBox={`0 0 ${VW} ${VH}`}
              aria-hidden="true"
              focusable="false"
            >
              <text className="impact-title" x={14} y={22}>
                Impact: {data.total} students (headcount)
              </text>

              {/* Incident column */}
              <rect
                className={`impact-column impact-column-${data.incident.state === 'none' ? 'muted' : 'red'}`}
                x={LEFT_X}
                y={TOP}
                width={COL_W}
                height={FLOW_H}
                rx={4}
              />
              <text
                className="impact-incident-label"
                x={LEFT_X - 8}
                y={TOP + FLOW_H / 2 - 4}
                textAnchor="end"
              >
                Cooling fault
              </text>
              <text
                className="impact-incident-sub"
                x={LEFT_X - 8}
                y={TOP + FLOW_H / 2 + 11}
                textAnchor="end"
              >
                {truncate(data.incident.room, 78, 9.5)}
              </text>

              {/* Incident → section ribbons */}
              {data.sections.map(section => {
                const slot = slotByKey(sectionSlots, section.key)
                if (!slot) return null
                return (
                  <path
                    key={`in-${section.key}`}
                    className="impact-ribbon impact-ribbon-red"
                    d={ribbonPath(LEFT_X + COL_W, slot.y, slot.h, MID_X, slot.y, slot.h)}
                  />
                )
              })}

              {/* Section columns */}
              {data.sections.map(section => {
                const slot = slotByKey(sectionSlots, section.key)
                if (!slot) return null
                return (
                  <g key={`sec-${section.key}`}>
                    <rect
                      className="impact-column impact-column-amber"
                      x={MID_X}
                      y={slot.y}
                      width={COL_W}
                      height={slot.h}
                      rx={4}
                    />
                    <text className="impact-section-label" x={MID_X + COL_W + 10} y={slot.y + slot.h / 2 - 2}>
                      {section.code}
                    </text>
                    <text className="impact-section-sub" x={MID_X + COL_W + 10} y={slot.y + slot.h / 2 + 12}>
                      {truncate(`${section.headcount} ${stateText(section.state)}`, 76, 9.5)}
                    </text>
                  </g>
                )
              })}

              {/* Section → outcome ribbons */}
              {data.sections.map((section, index) => {
                const sectionSlot = slotByKey(sectionSlots, section.key)
                const outcome = data.outcomes.find(o => o.key === section.key) ?? data.outcomes[index]
                const outcomeSlot = outcome ? slotByKey(outcomeSlots, outcome.key) : undefined
                if (!sectionSlot || !outcome || !outcomeSlot) return null
                const toneKey = tone(outcome.color)
                return (
                  <path
                    key={`out-${section.key}`}
                    className={`impact-ribbon impact-ribbon-${toneKey}`}
                    d={ribbonPath(MID_X + COL_W, sectionSlot.y, sectionSlot.h, RIGHT_X, outcomeSlot.y, outcomeSlot.h)}
                  />
                )
              })}

              {/* Outcome columns + labels */}
              {data.outcomes.map((outcome, index) => {
                const slot = outcomeSlots[index]
                if (!slot) return null
                const toneKey = tone(outcome.color)
                return (
                  <g key={`oc-${outcome.key}`}>
                    <rect
                      className={`impact-column impact-column-${toneKey}`}
                      x={RIGHT_X}
                      y={slot.y}
                      width={COL_W}
                      height={slot.h}
                      rx={4}
                    />
                    <text
                      className={`impact-outcome-label impact-tone-${toneKey}`}
                      x={RIGHT_X + COL_W + 12}
                      y={slot.y + slot.h / 2 - 12}
                    >
                      {truncate(outcome.label, 126, 10.5)}
                    </text>
                    <text
                      className="impact-outcome-head"
                      x={RIGHT_X + COL_W + 12}
                      y={slot.y + slot.h / 2 + 2}
                    >
                      {truncate(`${outcome.headcount} students · ${outcome.state}`, 126, 9.5)}
                    </text>
                    <text
                      className="impact-outcome-sub"
                      x={RIGHT_X + COL_W + 12}
                      y={slot.y + slot.h / 2 + 15}
                    >
                      {truncate(outcome.detail, 126, 9)}
                    </text>
                  </g>
                )
              })}

              {data.sections.length === 0 && data.outcomes.length === 0 && (
                <text className="impact-empty" x={VW / 2} y={TOP + FLOW_H / 2} textAnchor="middle">
                  No affected sections recorded
                </text>
              )}
            </svg>
          </div>
          <p className="impact-note">{data.note}</p>
        </>
      )}
    </VizFrame>
  )
}

export default ImpactRibbons
