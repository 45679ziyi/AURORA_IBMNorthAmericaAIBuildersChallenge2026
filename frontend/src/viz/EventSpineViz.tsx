/**
 * EventSpineViz — swimlane timeline of one canonical event across five roles.
 *
 * One SVG lane chart (plus a vertical-list fallback on narrow screens). Every
 * number, label and status comes from GET /viz/spine/{eventId}; nodes are
 * revealed as the virtual clock passes them, edges to future nodes stay hidden.
 */
import { useNow } from '../hooks/useNow'
import { getDemoActor, getDemoTenant } from '../api/client'
import { getClock, getTz } from '../lib/time'
import { getVizSpine, useViz } from './vizApi'
import type { SpineData, SpineNode } from './types'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import { bezierPath, fmtMinutes, laneLayout } from './geometry'
import './EventSpineViz.css'

// ── Geometry constants (viewBox units) ───────────────────────────────────────
const BASE_WIDTH = 880
const LANE_TOP = 24
const LANE_PITCH = 76
const LANE_HEIGHT = 60
const NODE_HEIGHT = 44
const NODE_MIN_WIDTH = 150
const NODE_CHAR_WIDTH = 7.3
const AXIS_GAP = 28
const LANE_GAP = 14

const KIND_ORDER: SpineNode['kind'][] = ['signal', 'work', 'decision', 'notify', 'denied', 'done']

const KIND_NAME: Record<SpineNode['kind'], string> = {
  signal: 'Signal',
  work: 'Work',
  decision: 'Decision',
  notify: 'Notify',
  denied: 'Denied',
  done: 'Done',
}

// ── Small pure helpers ───────────────────────────────────────────────────────

/** Node card width — the reference formula, kept identical to the prototype. */
function nodeWidth(node: SpineNode): number {
  return Math.max(NODE_MIN_WIDTH, node.label.length * NODE_CHAR_WIDTH)
}

/** Trim text to fit an estimated pixel width (no text metrics in SVG). */
function truncate(text: string, maxWidth: number, fontSize: number): string {
  const perChar = fontSize * 0.56
  const maxChars = Math.max(1, Math.floor(maxWidth / perChar))
  if (text.length <= maxChars) return text
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

/** Present the API title with a leading capital (the projection sends lowercase). */
function displayTitle(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value
}

/** Minutes-of-day for `now` in the campus timezone. */
function clockMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
    timeZone: getTz(),
  }).formatToParts(now)
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? 0)
  const minute = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  return hour * 60 + minute
}

/** Parse the projection's "HH:MM" window labels into minutes-of-day. */
function parseClock(value: string): number {
  const [hour, minute] = value.split(':').map(Number)
  return (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0)
}

function laneTop(lane: number): number {
  return LANE_TOP + Math.max(0, lane) * LANE_PITCH
}

function laneCenter(lane: number): number {
  return laneTop(lane) + LANE_HEIGHT / 2
}

/** The API status is authoritative; fall back to the node times if unexpected. */
function resolveStatus(data: SpineData, nowMinutes: number): string {
  if (data.status === 'not yet' || data.status === 'in progress' || data.status === 'resolved') {
    return data.status
  }
  const times = data.nodes.map(n => n.t)
  if (times.length === 0) return 'not yet'
  if (nowMinutes < Math.min(...times)) return 'not yet'
  if (nowMinutes >= Math.max(...times)) return 'resolved'
  return 'in progress'
}

interface SpineGeometry {
  viewW: number
  viewH: number
  centers: Record<string, number>
  widths: Record<string, number>
  ticks: { minute: number; x: number }[]
}

/**
 * Lay out lanes with `laneLayout`, mapping the API window onto the plot area.
 * Only the visible nodes are placed; because laneLayout is order-preserving a
 * later node can never push an earlier one, so positions stay stable as the
 * virtual clock advances.
 */
function buildGeometry(data: SpineData, visible: SpineNode[]): SpineGeometry {
  const widths: Record<string, number> = {}
  let maxWidth = NODE_MIN_WIDTH
  for (const node of data.nodes) {
    const width = nodeWidth(node)
    widths[node.id] = width
    maxWidth = Math.max(maxWidth, width)
  }

  const laneCount = Math.max(1, data.lanes.length)
  const viewH = LANE_TOP + (laneCount - 1) * LANE_PITCH + LANE_HEIGHT + AXIS_GAP + 16

  const from = parseClock(data.window.from)
  const to = Math.max(from + 1, parseClock(data.window.to))
  const half = Math.min(maxWidth / 2, BASE_WIDTH / 3)
  const axisStart = half + 10
  const axisEnd = Math.max(axisStart + 40, BASE_WIDTH - half - 10)
  const at = (t: number) => axisStart + ((t - from) / (to - from)) * (axisEnd - axisStart)

  const centers: Record<string, number> = {}
  for (let lane = 0; lane < laneCount; lane += 1) {
    const laneNodes = visible.filter(node => node.lane === lane)
    if (laneNodes.length === 0) continue
    Object.assign(centers, laneLayout(laneNodes, at, nodeWidth, LANE_GAP))
  }

  let contentRight = 0
  for (const node of visible) {
    contentRight = Math.max(contentRight, (centers[node.id] ?? 0) + (widths[node.id] ?? 0) / 2)
  }
  const viewW = Math.max(BASE_WIDTH, Math.ceil(contentRight) + 12)

  const span = to - from
  const step = span <= 75 ? 10 : span <= 150 ? 15 : span <= 300 ? 30 : 60
  const ticks: { minute: number; x: number }[] = []
  for (let minute = Math.ceil(from / step) * step; minute <= to; minute += step) {
    ticks.push({ minute, x: at(minute) })
  }

  return { viewW, viewH, centers, widths, ticks }
}

// ── Sub-views ────────────────────────────────────────────────────────────────

function SpineHead({ data, status }: { data: SpineData | null; status: string }) {
  const statusClass = status.replace(/\s+/g, '-')
  return (
    <div className="spine-head">
      {data && <code className="spine-canonical">{data.canonical_id}</code>}
      {data && <span className={`spine-status is-${statusClass}`}>{status}</span>}
      <SimulationTag />
    </div>
  )
}

function SpineLegend() {
  return (
    <div className="viz-legend spine-legend">
      {KIND_ORDER.map(kind => (
        <span key={kind}>
          <i className={`spine-swatch spine-kind-${kind}`} aria-hidden="true" />
          {KIND_NAME[kind]}
        </span>
      ))}
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────

export interface EventSpineVizProps {
  eventId: string
  className?: string
}

export function EventSpineViz({ eventId, className }: EventSpineVizProps) {
  const { now, simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? ''}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(() => getVizSpine(eventId), refreshKey)

  const clock = getClock()
  const nowMinutes = clockMinutes(now)
  const nowLabel = fmtMinutes(nowMinutes, clock)

  const visible = data ? data.nodes.filter(node => node.t <= nowMinutes) : []
  const status = data ? resolveStatus(data, nowMinutes) : ''
  const geometry = data ? buildGeometry(data, visible) : null
  const laneCount = data ? Math.max(1, data.lanes.length) : 1

  const denied = data?.denied[0]
  const deniedNode = denied && data ? data.nodes.find(node => node.id === denied.node) : undefined
  const deniedLabel = deniedNode?.label ?? denied?.node ?? ''
  const deniedShown = Boolean(deniedNode && deniedNode.t <= nowMinutes)

  const ariaLabel = data
    ? [
        `Event spine for ${displayTitle(data.title)}.`,
        `Canonical event ${data.canonical_id}, status ${status}.`,
        `${visible.length} of ${data.nodes.length} steps shown at ${nowLabel}.`,
        `Lanes: ${data.lanes.join(', ')}.`,
        denied && deniedShown
          ? `Denied step "${deniedLabel}" carries policy ${denied.reason_code}: ${denied.reason}`
          : null,
      ].filter(Boolean).join(' ')
    : 'Event spine'

  const table: VizTable | undefined = data
    ? {
        caption: `${displayTitle(data.title)}. ${data.note} Showing ${visible.length} of ${data.nodes.length} steps at ${nowLabel}; status ${status}.`,
        columns: ['Step', 'Lane', 'Time', 'Kind', 'Detail'],
        rows: visible.map(node => [
          node.label,
          data.lanes[node.lane] ?? `Lane ${node.lane + 1}`,
          node.time,
          KIND_NAME[node.kind],
          node.sub,
        ]),
      }
    : undefined

  const groups: { time: string; nodes: SpineNode[] }[] = []
  for (const node of visible) {
    const last = groups[groups.length - 1]
    if (last && last.time === node.time) last.nodes.push(node)
    else groups.push({ time: node.time, nodes: [node] })
  }

  const lastBandBottom = laneTop(laneCount - 1) + LANE_HEIGHT

  return (
    <VizFrame
      className={`spine-viz${className ? ` ${className}` : ''}`}
      title="Event spine"
      tag={`one event · ${data?.lanes.length ?? 5} lanes`}
      description={data
        ? `${displayTitle(data.title)} · ${visible.length} of ${data.nodes.length} steps shown at ${nowLabel}`
        : undefined}
      ariaLabel={ariaLabel}
      table={table}
      loading={loading}
      error={error}
      action={<SpineHead data={data} status={status} />}
    >
      {data && geometry && (
        <>
          <div className="spine-svg-wrap">
            <svg
              className="viz-svg spine-svg"
              viewBox={`0 0 ${geometry.viewW} ${geometry.viewH}`}
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                {KIND_ORDER.map(kind => (
                  <marker
                    key={kind}
                    id={`spine-arrow-${kind}`}
                    viewBox="0 0 8 8"
                    refX={7}
                    refY={4}
                    markerWidth={7}
                    markerHeight={7}
                    orient="auto"
                  >
                    <path className={`spine-arrow spine-arrow-${kind}`} d="M0 0L8 4L0 8z" />
                  </marker>
                ))}
              </defs>

              {/* Lane bands + labels */}
              {data.lanes.map((lane, index) => (
                <g key={`${lane}-${index}`}>
                  <rect
                    className={`spine-band${index % 2 === 1 ? ' spine-band-alt' : ''}`}
                    x={0}
                    y={laneTop(index)}
                    width={geometry.viewW}
                    height={LANE_HEIGHT}
                    rx={10}
                  />
                  <text className="spine-lane-label" x={12} y={laneTop(index) - 7}>
                    {lane.toUpperCase()}
                  </text>
                </g>
              ))}

              {/* Time axis */}
              {geometry.ticks.map(tick => (
                <g key={tick.minute}>
                  <line
                    className="spine-tick-grid"
                    x1={tick.x}
                    y1={LANE_TOP}
                    x2={tick.x}
                    y2={lastBandBottom}
                  />
                  <text
                    className="spine-tick-label"
                    x={tick.x}
                    y={lastBandBottom + 20}
                    textAnchor="middle"
                  >
                    {fmtMinutes(tick.minute, clock)}
                  </text>
                </g>
              ))}

              {/* Edges: curved between lanes, straight inside a lane */}
              {data.edges.map(([fromId, toId]) => {
                const fromNode = data.nodes.find(node => node.id === fromId)
                const toNode = data.nodes.find(node => node.id === toId)
                if (!fromNode || !toNode) return null
                if (fromNode.t > nowMinutes || toNode.t > nowMinutes) return null
                const x1 = geometry.centers[fromId]
                const x2 = geometry.centers[toId]
                if (x1 === undefined || x2 === undefined) return null
                const y1 = laneCenter(fromNode.lane)
                const y2 = laneCenter(toNode.lane)
                const sameLane = fromNode.lane === toNode.lane
                const d = sameLane
                  ? `M ${x1 + (geometry.widths[fromId] ?? 0) / 2} ${y1} L ${x2 - (geometry.widths[toId] ?? 0) / 2} ${y2}`
                  : bezierPath(
                      x1,
                      y1 + (y2 > y1 ? NODE_HEIGHT / 2 : -NODE_HEIGHT / 2),
                      x2,
                      y2 + (y2 > y1 ? -NODE_HEIGHT / 2 : NODE_HEIGHT / 2),
                    )
                return (
                  <path
                    key={`${fromId}-${toId}`}
                    className={`spine-edge spine-edge-${toNode.kind}`}
                    d={d}
                    markerEnd={`url(#spine-arrow-${toNode.kind})`}
                  />
                )
              })}

              {/* Node cards */}
              {visible.map(node => {
                const center = geometry.centers[node.id]
                if (center === undefined) return null
                const width = geometry.widths[node.id] ?? NODE_MIN_WIDTH
                const y = laneCenter(node.lane)
                const left = center - width / 2
                const textLeft = left + 25
                const innerWidth = width - 30
                return (
                  <g key={node.id} className={`spine-node spine-node-${node.kind}`}>
                    <rect
                      className="spine-node-rect"
                      x={left}
                      y={y - NODE_HEIGHT / 2}
                      width={width}
                      height={NODE_HEIGHT}
                      rx={10}
                    />
                    <circle className="spine-node-dot" cx={left + 13} cy={y} r={4.5} />
                    <text className="spine-node-label" x={textLeft} y={y - 3}>
                      {node.label}
                    </text>
                    <text className="spine-node-sub" x={textLeft} y={y + 12}>
                      {truncate(node.sub, innerWidth, 10.5)}
                    </text>
                  </g>
                )
              })}

              {visible.length === 0 && (
                <text
                  className="spine-empty"
                  x={geometry.viewW / 2}
                  y={laneCenter(Math.floor(laneCount / 2))}
                  textAnchor="middle"
                >
                  No steps recorded yet at {nowLabel}
                </text>
              )}
            </svg>
          </div>

          {/* Narrow-screen vertical timeline (same data, grouped by time) */}
          {groups.length > 0 ? (
            <ol className="spine-list">
              {groups.map(group => (
                <li key={group.time} className="spine-list-group">
                  <span className="spine-list-time">{group.time}</span>
                  <ul className="spine-list-items">
                    {group.nodes.map(node => (
                      <li key={node.id} className={`spine-list-item spine-kind-${node.kind}`}>
                        <span className="spine-list-dot" aria-hidden="true" />
                        <span className="spine-list-body">
                          <span className="spine-list-lane">
                            {data.lanes[node.lane] ?? `Lane ${node.lane + 1}`} · {KIND_NAME[node.kind]}
                          </span>
                          <span className="spine-list-label">{node.label}</span>
                          {node.sub && <span className="spine-list-sub">{node.sub}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <p className="spine-list spine-list-empty">No steps recorded yet at {nowLabel}.</p>
          )}

          <div className="spine-footer">
            {denied && deniedShown && (
              <p className="spine-denied">
                <span className="spine-denied-tag">Denied</span>
                <span>
                  <strong>{deniedLabel}</strong> · <code>{denied.reason_code}</code> — {denied.reason}
                </span>
              </p>
            )}
            <SpineLegend />
            <p className="spine-note">{data.note}</p>
          </div>
        </>
      )}
    </VizFrame>
  )
}

export default EventSpineViz
