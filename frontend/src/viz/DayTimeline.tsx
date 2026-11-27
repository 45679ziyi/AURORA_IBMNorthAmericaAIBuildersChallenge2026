/**
 * DayTimeline — visual 6 from the showpiece reference.
 *
 * Classes, the planner's automatic study blocks, the Career Fair that moved
 * onto the afternoon, the conflict hatch and the deadline, drawn from
 * `GET /viz/day`. The frontend never computes the schedule; it only draws the
 * projection at the current virtual time.
 */
import { useMemo } from 'react'
import { useNow } from '../hooks/useNow'
import { getDemoActor, getDemoTenant } from '../api/client'
import { VizFrame, SimulationTag, type VizTable } from './VizFrame'
import { getVizDay } from './vizApi'
import { useViz } from './vizApi'
import { fmtMinutes, scaleLinear } from './geometry'
import type { DayBar, DayData } from './types'
import './DayTimeline.css'

const X0 = 150
const X1 = 1150
const LANES = ['Classes', 'AURORA blocks', 'Events', 'Deadline'] as const
const LANE_Y = [64, 122, 180, 238]
const LANE_H = 36

interface Bar {
  x: number
  w: number
  y: number
  label: string
  sub: string
  kind: 'class' | 'block' | 'event' | 'deadline'
}

function buildModel(data: DayData) {
  const scale = scaleLinear([450, 1200], [X0, X1])
  const bars: Bar[] = []

  const add = (item: DayBar, lane: number, kind: Bar['kind'], sub?: string) => {
    const x = Math.max(X0, scale(item.start_min))
    const w = Math.max(8, scale(item.end_min) - x)
    bars.push({
      x, w, y: LANE_Y[lane] - LANE_H / 2,
      label: item.label,
      sub: sub ?? `${fmtMinutes(item.start_min, data.clock)}–${fmtMinutes(item.end_min, data.clock)}`,
      kind,
    })
  }

  data.classes.forEach(c => add(c, 0, 'class', `${fmtMinutes(c.start_min, data.clock)} · ${c.room ?? ''}`))
  data.blocks.forEach(b => {
    const width = Math.max(8, scale(b.end_min) - Math.max(X0, scale(b.start_min)))
    const narrow = width < 120
    add({ ...b, label: narrow ? 'Study' : 'Study block' }, 1, 'block',
        narrow ? '' : 'automatic')
  })
  data.events.forEach(e => add(e, 2, 'event', `${fmtMinutes(e.start_min, data.clock)}–${fmtMinutes(e.end_min, data.clock)}`))

  const conflict = data.conflict
    ? {
        x: scale(data.conflict.start_min),
        w: Math.max(6, scale(data.conflict.end_min) - scale(data.conflict.start_min)),
        label: data.conflict.label,
      }
    : null

  const window = data.window
    ? {
        x: scale(data.window.start_min),
        w: Math.max(6, scale(data.window.end_min) - scale(data.window.start_min)),
        label: `Attend ${data.window.start}–${data.window.end} · leave by ${data.window.leave_by}`,
      }
    : null

  const ticks: { x: number; label: string }[] = []
  for (let m = 480; m <= 1200; m += 60) {
    ticks.push({ x: scale(m), label: fmtMinutes(m, data.clock) })
  }

  const nowX = scale(data.now_min)

  const table: VizTable = {
    caption: `A student's day at ${data.now}: ${data.classes.length} classes, ` +
      `${data.blocks.length} automatic study blocks, ${data.events.length} event, ` +
      `deadline ${data.deadline.time}.`,
    columns: ['Lane', 'Item', 'Start', 'End', 'Detail'],
    rows: [
      ...data.classes.map(c => ['Classes', c.label, c.start, c.end, c.room ?? ''] as (string | number)[]),
      ...data.blocks.map(b => ['AURORA blocks', b.label, b.start, b.end, 'automatic'] as (string | number)[]),
      ...data.events.map(e => ['Events', e.label, e.start, e.end, e.sub ?? ''] as (string | number)[]),
      ['Deadline', data.deadline.label, data.deadline.time, '—', 'tonight'] as (string | number)[],
    ],
  }

  return { bars, conflict, window, ticks, nowX, table }
}

export function DayTimeline() {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoTenant()}|${getDemoActor()}`
  const { data, loading, error } = useViz(getVizDay, refreshKey)
  const model = useMemo(() => (data ? buildModel(data) : null), [data])

  return (
    <VizFrame
      title="A student's day"
      tag="conflict, resolved"
      description="Classes, the planner's automatic study blocks, the Career Fair that moved onto the same afternoon, and the one window that works. The hatched overlap is real."
      ariaLabel={model
        ? `A student's day at ${data?.now}: three classes at 10:00, 12:30 and 15:00; ` +
          `${data?.blocks.length} automatic study blocks; the Career Fair 14:00 to 17:00 ` +
          `with a 14:00 to 14:45 attendance window; deadline at 23:59.`
        : "A student's day"}
      table={model?.table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
    >
      {model && data && (
        <div
          className="dt-scroll"
          tabIndex={0}
          role="group"
          aria-label="Student day timeline. Scroll horizontally to see the full day."
        >
        <svg className="viz-svg dt-svg" viewBox="0 0 1200 300" role="presentation">
          <defs>
            <pattern id="dt-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" className="dt-hatch-line" />
            </pattern>
          </defs>

          {LANES.map((lane, i) => (
            <g key={lane}>
              <rect x="20" y={LANE_Y[i] - LANE_H / 2 - 8} width="1160" height={LANE_H + 16}
                    rx="10" className={i % 2 ? 'dt-lane dt-lane-alt' : 'dt-lane'} />
              <text x="34" y={LANE_Y[i] + 5} className="dt-lane-label">{lane}</text>
            </g>
          ))}

          {model.ticks.map(t => (
            <g key={t.x}>
              <line x1={t.x} y1="30" x2={t.x} y2={LANE_Y[3] + 28} className="dt-tick" />
              <text x={t.x} y={LANE_Y[3] + 52} textAnchor="middle" className="dt-tick-label">{t.label}</text>
            </g>
          ))}

          {model.bars.map((b, i) => (
            <g key={`${b.kind}-${i}`} className={`dt-bar dt-bar-${b.kind}`}>
              <rect x={b.x} y={b.y} width={b.w} height={LANE_H} rx="8" className="dt-bar-box" />
              <text x={b.x + 8} y={b.y + 15} className="dt-bar-label">
                {b.label.length > 22 ? `${b.label.slice(0, 21)}…` : b.label}
              </text>
              <text x={b.x + 8} y={b.y + 29} className="dt-bar-sub">
                {b.sub.length > 26 ? `${b.sub.slice(0, 25)}…` : b.sub}
              </text>
            </g>
          ))}

          {model.conflict && (
            <g className="dt-conflict">
              <rect x={model.conflict.x} y={LANE_Y[0] - LANE_H / 2} width={model.conflict.w} height={LANE_H}
                    fill="url(#dt-hatch)" className="dt-conflict-box" />
              <rect x={model.conflict.x} y={LANE_Y[2] - LANE_H / 2} width={model.conflict.w} height={LANE_H}
                    fill="url(#dt-hatch)" className="dt-conflict-box" />
              <text x={model.conflict.x + model.conflict.w / 2} y={LANE_Y[2] - LANE_H / 2 - 8}
                    textAnchor="middle" className="dt-conflict-label">conflict</text>
            </g>
          )}

          {model.window && (
            <g className="dt-window">
              <rect x={model.window.x} y={LANE_Y[2] + LANE_H / 2 + 2} width={model.window.w} height="4" rx="2"
                    className="dt-window-bar" />
              <text x={model.window.x} y={LANE_Y[2] + LANE_H / 2 + 18} className="dt-window-label">
                {model.window.label}
              </text>
            </g>
          )}

          <g className="dt-deadline">
            <rect x="990" y={LANE_Y[3] - 14} width="180" height="28" rx="14" className="dt-deadline-chip" />
            <text x="1080" y={LANE_Y[3] + 5} textAnchor="middle" className="dt-deadline-label">
              Due 23:59 tonight
            </text>
          </g>

          <g className="dt-now">
            <line x1={model.nowX} y1="26" x2={model.nowX} y2={LANE_Y[3] + 26} className="dt-now-line" />
            <rect x={model.nowX - 30} y="8" width="60" height="18" rx="9" className="dt-now-chip" />
            <text x={model.nowX} y="21" textAnchor="middle" className="dt-now-label">{data.now}</text>
          </g>
        </svg>
        </div>
      )}
    </VizFrame>
  )
}
