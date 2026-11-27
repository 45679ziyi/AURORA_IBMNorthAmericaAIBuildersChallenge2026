/**
 * ReachRings — one ring per audience: how many were notified and how much of
 * that audience acknowledged. Counts and suppression ("<5") come from
 * GET /viz/reach/{eventId}; the arc is the acknowledged fraction.
 */
import { useNow } from '../hooks/useNow'
import { getDemoActor, getDemoTenant } from '../api/client'
import { getVizReach, useViz } from './vizApi'
import type { ReachData, ReachRow } from './types'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import './ReachRings.css'

const VW = 460
const MARGIN = 44
const CY = 106
const STROKE = 9

type Tone = 'dawn' | 'violet' | 'amber' | 'blue' | 'green' | 'red' | 'muted'

const TONES: Tone[] = ['dawn', 'violet', 'amber', 'blue', 'green', 'red', 'muted']

function tone(value: string): Tone {
  const key = (value || '').toLowerCase()
  return (TONES as string[]).includes(key) ? key as Tone : 'dawn'
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function truncate(text: string, maxWidth: number, fontSize: number): string {
  const perChar = fontSize * 0.56
  const maxChars = Math.max(1, Math.floor(maxWidth / perChar))
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

function displayCount(row: ReachRow): string {
  if (!row.notified) return '0'
  return typeof row.count === 'number' ? String(row.count) : row.count
}

function ackText(row: ReachRow): string {
  return row.notified ? `${Math.round(clamp01(row.ack_ratio) * 100)}% acknowledged` : 'not notified yet'
}

// ── Main component ───────────────────────────────────────────────────────────

export interface ReachRingsProps {
  eventId: string
  className?: string
}

export function ReachRings({ eventId, className }: ReachRingsProps) {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? ''}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(() => getVizReach(eventId), refreshKey)

  const rows = data?.rows ?? []
  const rowCount = Math.max(1, rows.length)
  const spacing = (VW - MARGIN * 2) / rowCount
  const radius = Math.min(34, spacing / 2 - 9)
  const countFont = radius < 28 ? 17 : 24
  const labelY = CY + radius + 20
  const ackY = labelY + 14
  const whenY = ackY + 13
  const viewH = whenY + 10

  const ariaLabel = data
    ? [
        'Reach rings for this event.',
        ...data.rows.map(row =>
          `${row.label}: ${displayCount(row)}, ${ackText(row)}${row.notified ? `, notified at ${row.notified_at}` : ''}.`,
        ),
        data.note,
        data.acknowledgements ? `Acknowledgments are ${data.acknowledgements}.` : null,
      ].filter(Boolean).join(' ')
    : 'Reach rings'

  const table: VizTable | undefined = data
    ? {
        caption: [data.note, data.acknowledgements ? `Acknowledgments are ${data.acknowledgements}.` : null]
          .filter(Boolean).join(' '),
        columns: ['Audience', 'Count', 'Acknowledged', 'Acknowledged %', 'Notified at'],
        rows: data.rows.map(row => [
          row.label,
          displayCount(row),
          row.acknowledged,
          `${Math.round(clamp01(row.ack_ratio) * 100)}%`,
          row.notified ? row.notified_at : 'not notified',
        ]),
      }
    : undefined

  return (
    <VizFrame
      className={`reach-rings${className ? ` ${className}` : ''}`}
      title="Reach"
      tag="who knows"
      ariaLabel={ariaLabel}
      table={table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
    >
      {data && (
        <>
          <div className="reach-svg-wrap">
            <svg
              className="viz-svg reach-svg"
              viewBox={`0 0 ${VW} ${viewH}`}
              aria-hidden="true"
              focusable="false"
            >
              <text className="reach-title" x={14} y={22}>Reach of this event</text>

              {rows.map((row, index) => {
                const cx = MARGIN + spacing * (index + 0.5)
                const toneKey = tone(row.color)
                const ratio = row.notified ? clamp01(row.ack_ratio) : 0
                const circumference = 2 * Math.PI * radius
                return (
                  <g key={`${row.role}-${index}`} className="reach-ring">
                    <circle
                      className="reach-track"
                      cx={cx}
                      cy={CY}
                      r={radius}
                      strokeWidth={STROKE}
                    />
                    {row.notified && ratio > 0 && (
                      <>
                        <circle
                          className={`reach-halo reach-stroke-${toneKey}`}
                          cx={cx}
                          cy={CY}
                          r={radius}
                          strokeWidth={STROKE}
                          opacity={0.22}
                        />
                        <circle
                          className={`reach-arc reach-stroke-${toneKey}`}
                          cx={cx}
                          cy={CY}
                          r={radius}
                          strokeWidth={STROKE}
                          strokeDasharray={`${circumference * ratio} ${circumference}`}
                          transform={`rotate(-90 ${cx} ${CY})`}
                        />
                      </>
                    )}
                    <text
                      className={`reach-count${radius < 28 ? ' reach-count-sm' : ''}${row.notified ? '' : ' reach-count-muted'}`}
                      x={cx}
                      y={CY + countFont * 0.36}
                      textAnchor="middle"
                    >
                      {displayCount(row)}
                    </text>
                    <text className="reach-label" x={cx} y={labelY} textAnchor="middle">
                      {truncate(row.label, spacing - 6, 10)}
                    </text>
                    <text className="reach-ack" x={cx} y={ackY} textAnchor="middle">
                      {ackText(row)}
                    </text>
                    <text className="reach-when" x={cx} y={whenY} textAnchor="middle">
                      {row.notified ? `notified ${row.notified_at}` : '—'}
                    </text>
                  </g>
                )
              })}

              {rows.length === 0 && (
                <text className="reach-empty" x={VW / 2} y={CY} textAnchor="middle">
                  No audience rows recorded for this event
                </text>
              )}
            </svg>
          </div>
          <p className="reach-note">{data.note}</p>
          {data.acknowledgements && (
            <p className="reach-note reach-note-muted">
              Acknowledgments are {data.acknowledgements}.
              {data.staff_view ? ' Counts-only view.' : ''}
            </p>
          )}
        </>
      )}
    </VizFrame>
  )
}

export default ReachRings
