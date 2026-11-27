/**
 * CampusMapViz — the campus map projection from GET /viz/map.
 *
 * Everything drawn here is derived from the server projection: building
 * coordinates, walking minutes, covered walkways, the Wi-Fi zone, the rain
 * window, the sessions in progress, the incident and Alex's route.  Nothing
 * about the campus is hard-coded.
 *
 * The SVG is decorative — VizFrame owns role="img" + the aria-label — and the
 * same facts are mirrored in VizFrame's hidden data table (one row per
 * building).  Under 720px the SVG is hidden and a building list with status
 * chips is shown instead, so the panel is never empty on a phone.
 */
import { useId, useMemo } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import { useNow } from '../hooks/useNow'
import { hullPath, clamp, scaleLinear, type Pt } from './geometry'
import type { Building, MapData } from './types'
import { getVizMap, useViz } from './vizApi'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import './CampusMapViz.css'

// ── Canvas geometry (SVG user units) ────────────────────────────────────────

const VB_W = 1200
const VB_H = 580
const PAD_X = 96
const PAD_Y = 74

/** Only draw an edge when the walk is short enough to read at this zoom. */
const MAX_WALK_EDGE = 9
/** Only print a minute label on the shortest edges. */
const MAX_WALK_LABEL = 6

// ── Model ───────────────────────────────────────────────────────────────────

type ChipTone = 'ok' | 'incident' | 'resolved' | 'wifi' | 'class'

interface Chip {
  label: string
  tone: ChipTone
}

interface Pill {
  label: string
  x: number
  y: number
  w: number
  h: number
  tx: number
  ty: number
}

interface NodeView {
  id: string
  name: string
  kind: string
  cx: number
  cy: number
  r: number
  kindCls: string
  incident: 'active' | 'resolved' | null
  pills: Pill[]
  chips: Chip[]
  sessionCodes: string[]
  status: string
}

interface EdgeView {
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
  covered: boolean
  label: string | null
  lx: number
  ly: number
}

interface WifiView {
  cx: number
  cy: number
  rx: number
  ry: number
  labelX: number
  labelY: number
}

interface MoveView {
  d: string
  label: string
  lx: number
  ly: number
}

interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
  done: boolean
}

interface AlexView {
  x: number
  y: number
  ty: number
  label: string
  anchor: 'start' | 'end'
  dx: number
}

interface ListRow {
  id: string
  name: string
  meta: string
  chips: Chip[]
}

interface MapModel {
  nodes: NodeView[]
  edges: EdgeView[]
  footprint: string | null
  wifi: WifiView | null
  rainLabel: string | null
  move: MoveView | null
  segments: Segment[]
  alex: AlexView | null
  incident: { nodeId: string | null; room: string; at: string; state: 'none' | 'active' | 'resolved' }
  nowLabel: string
  leaveBy: string
  table: VizTable
  ariaLabel: string
  listRows: ListRow[]
}

interface Projection {
  x: (v: number) => number
  y: (v: number) => number
  pt: (p: { x: number; y: number }) => Pt
}

/** One shared scale for both axes so the campus keeps its shape. */
function makeProjection(buildings: Building[]): Projection {
  const xs = buildings.map(b => b.x)
  const ys = buildings.map(b => b.y)
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  const innerW = VB_W - PAD_X * 2
  const innerH = VB_H - PAD_Y * 2
  const s = Math.min(innerW / Math.max(x1 - x0, 1), innerH / Math.max(y1 - y0, 1))
  const ox = PAD_X + (innerW - (x1 - x0) * s) / 2
  const oy = PAD_Y + (innerH - (y1 - y0) * s) / 2
  const sx = scaleLinear([x0, x1], [ox, ox + (x1 - x0) * s])
  const sy = scaleLinear([y0, y1], [oy, oy + (y1 - y0) * s])
  return { x: sx, y: sy, pt: p => ({ x: sx(p.x), y: sy(p.y) }) }
}

function radiusFor(kind: string): number {
  if (kind === 'library' || kind === 'student') return 21
  if (kind === 'academic') return 19
  return 16
}

function kindClass(kind: string): string {
  switch (kind) {
    case 'library': return 'cm-node-g--library'
    case 'student': return 'cm-node-g--student'
    case 'academic': return 'cm-node-g--academic'
    default: return 'cm-node-g--service'
  }
}

function kindLabel(kind: string): string {
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : 'Other'
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Resolve a room string ("JAV LH1", "CS-302") to a building id. */
function buildingForRoom(room: string, ids: string[]): string | null {
  const sorted = [...ids].sort((a, b) => b.length - a.length)
  for (const id of sorted) {
    if (room === id || room.startsWith(`${id}-`) || room.startsWith(`${id} `)) return id
  }
  return null
}

/** Walk keys are "A-B" for two-letter building ids; fall back to a scan. */
function parseWalkKey(key: string, ids: string[]): [string, string] | null {
  const parts = key.split('-')
  if (parts.length === 2 && ids.includes(parts[0]) && ids.includes(parts[1])) {
    return [parts[0], parts[1]]
  }
  const sorted = [...ids].sort((a, b) => b.length - a.length)
  for (const a of sorted) {
    if (!key.startsWith(`${a}-`)) continue
    const rest = key.slice(a.length + 1)
    if (ids.includes(rest)) return [a, rest]
  }
  return null
}

/** Format the API's 24h HH:MM in the tenant clock (12h or 24h). */
function formatClock(hhmm: string, clock: '12h' | '24h'): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm
  if (clock === '24h') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  const ap = h < 12 ? 'AM' : 'PM'
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`
}

function buildModel(data: MapData): MapModel {
  const ids = data.buildings.map(b => b.id)
  const byId = new Map(data.buildings.map(b => [b.id, b]))
  const incidentId = data.incident.state !== 'none' && byId.has(data.incident.building)
    ? data.incident.building
    : null
  const wifiIds = (data.wifi_zone ?? []).filter(id => byId.has(id))
  const wifiActive = data.wifi.state === 'active' && wifiIds.length > 0
  const sessionsByBuilding = new Map<string, { section: string; room: string; count: number }[]>()
  for (const s of data.sessions) {
    if (!byId.has(s.building)) continue
    const list = sessionsByBuilding.get(s.building) ?? []
    list.push({ section: s.section, room: s.room, count: s.count })
    sessionsByBuilding.set(s.building, list)
  }

  const nowText = formatClock(data.now, data.clock)
  const nowLabel = `${nowText} · ${data.time_zone.replace(/_/g, ' ')}`
  const leaveBy = `Alex · leave by ${data.route.leave_by}`

  if (data.buildings.length === 0) {
    return {
      nodes: [], edges: [], footprint: null, wifi: null, rainLabel: null, move: null,
      segments: [], alex: null,
      incident: { nodeId: null, room: data.incident.room, at: data.incident.at, state: data.incident.state },
      nowLabel, leaveBy,
      table: {
        caption: `Campus map at ${nowText} (${data.time_zone}). No buildings in this projection.`,
        columns: ['Building', 'Kind', 'Status', 'Sessions'],
        rows: [],
      },
      ariaLabel: `Campus map at ${nowText}. No buildings are available for this role.`,
      listRows: [],
    }
  }

  const proj = makeProjection(data.buildings)

  const nodes: NodeView[] = data.buildings.map(b => {
    const p = proj.pt(b)
    const r = radiusFor(b.kind)
    const incident: 'active' | 'resolved' | null =
      b.id === incidentId ? (data.incident.state === 'active' ? 'active' : 'resolved') : null
    const wifi = wifiActive && wifiIds.includes(b.id)
    const inSession = sessionsByBuilding.get(b.id) ?? []

    const pills: Pill[] = inSession.map((s, i) => {
      const w = Math.max(40, s.section.length * 6.8 + 20)
      const h = 20
      let top = p.y - r - 12 - h - i * 22
      if (top < 8) top = p.y + r + 14 + i * 22
      return { label: s.section, x: p.x - w / 2, y: top, w, h, tx: p.x, ty: top + 14 }
    })

    const chips: Chip[] = []
    if (incident === 'active') chips.push({ label: 'Incident active', tone: 'incident' })
    if (incident === 'resolved') chips.push({ label: 'Incident resolved', tone: 'resolved' })
    if (wifi) chips.push({ label: 'Wi-Fi degraded', tone: 'wifi' })
    for (const s of inSession) chips.push({ label: s.section, tone: 'class' })
    if (chips.length === 0) chips.push({ label: 'Normal', tone: 'ok' })

    const statusParts: string[] = []
    if (incident === 'active') statusParts.push('Incident active')
    if (incident === 'resolved') statusParts.push('Incident resolved')
    if (wifi) statusParts.push('Wi-Fi degraded')
    if (inSession.length > 0) statusParts.push(`${inSession.length} class in session`)

    return {
      id: b.id,
      name: b.name,
      kind: b.kind,
      cx: p.x,
      cy: p.y,
      r,
      kindCls: kindClass(b.kind),
      incident,
      pills,
      chips,
      sessionCodes: inSession.map(s => s.section),
      status: statusParts.join(' · ') || 'Normal',
    }
  })

  const edges: EdgeView[] = []
  const placedLabels: Pt[] = []
  for (const [key, minutes] of Object.entries(data.walk)) {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_WALK_EDGE) continue
    const pair = parseWalkKey(key, ids)
    if (!pair) continue
    const a = byId.get(pair[0])
    const b = byId.get(pair[1])
    if (!a || !b) continue
    const pa = proj.pt(a)
    const pb = proj.pt(b)
    const covered = data.covered.includes(key) ||
      data.covered.includes(`${pair[1]}-${pair[0]}`)

    // Minute labels sit just off the line on its normal, and never on top of
    // another minute label.
    let label: string | null = null
    let lx = 0
    let ly = 0
    if (minutes <= MAX_WALK_LABEL) {
      const dx = pb.x - pa.x
      const dy = pb.y - pa.y
      const len = Math.hypot(dx, dy) || 1
      const cx = clamp((pa.x + pb.x) / 2 + (dy / len) * 9, 26, VB_W - 26)
      const cy = clamp((pa.y + pb.y) / 2 - (dx / len) * 9, 20, VB_H - 20)
      const clash = placedLabels.some(p => Math.hypot(p.x - cx, p.y - cy) < 36)
      if (!clash) {
        label = `${minutes} min`
        lx = cx
        ly = cy
        placedLabels.push({ x: cx, y: cy })
      }
    }

    edges.push({ key, x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, covered, label, lx, ly })
  }

  const footprint = hullPath(data.buildings.map(b => proj.pt(b)), 14) || null

  let wifi: WifiView | null = null
  if (wifiActive) {
    const centers = wifiIds.map(id => proj.pt(byId.get(id) as Building))
    const cx = centers.reduce((sum, p) => sum + p.x, 0) / centers.length
    const cy = centers.reduce((sum, p) => sum + p.y, 0) / centers.length
    const radius = Math.max(...centers.map(p => Math.hypot(p.x - cx, p.y - cy))) + 86
    const ry = radius * 0.86
    wifi = {
      cx, cy, rx: radius * 1.05, ry,
      labelX: Math.min(Math.max(cx, 140), VB_W - 140),
      labelY: Math.max(52, cy - ry - 10),
    }
  }

  const rainLabel = data.rain ? `Rain ${data.rain.from}–${data.rain.to}` : null

  let move: MoveView | null = null
  if (data.move) {
    const fromB = buildingForRoom(data.move.from, ids) ?? incidentId
    const toB = buildingForRoom(data.move.to, ids)
    if (fromB && toB && fromB !== toB) {
      const a = proj.pt(byId.get(fromB) as Building)
      const b = proj.pt(byId.get(toB) as Building)
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2 - 52
      move = {
        d: `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`,
        label: `${data.sections.s2?.code ?? 'Section'} → ${data.move.to}`,
        lx: mx,
        ly: my + 4,
      }
    }
  }

  const segments: Segment[] = []
  data.route.legs.forEach((leg, i) => {
    const [a, b] = leg
    if (!a || !b || a === b) return
    const A = byId.get(a)
    const B = byId.get(b)
    if (!A || !B) return
    const pa = proj.pt(A)
    const pb = proj.pt(B)
    segments.push({ x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, done: i < data.route.done })
  })

  let alex: AlexView | null = null
  if (Number.isFinite(data.route.position.x) && Number.isFinite(data.route.position.y)) {
    const p = proj.pt(data.route.position)
    const anchor: 'start' | 'end' = p.x > VB_W * 0.72 ? 'end' : 'start'
    // Beside the dot, not under it: the building's name label lives there.
    const dx = anchor === 'end' ? -24 : 24
    alex = { x: p.x, y: p.y, ty: p.y + 6, label: `Alex · ${data.route.label}`, anchor, dx }
  }

  const table: VizTable = {
    caption: `Campus map at ${nowText} (${data.time_zone}): ${data.buildings.length} buildings. ` +
      `Alex: ${data.route.label}; leave by ${data.route.leave_by}.`,
    columns: ['Building', 'Kind', 'Status', 'Sessions'],
    rows: nodes.map(n => [
      n.name,
      kindLabel(n.kind),
      n.status,
      n.sessionCodes.length > 0 ? n.sessionCodes.join(', ') : '—',
    ]),
  }

  const ariaParts = [
    `Campus map at ${nowText} in ${data.time_zone.replace(/_/g, ' ')}.`,
    `${data.buildings.length} buildings.`,
  ]
  if (data.incident.state === 'active') {
    ariaParts.push(`Incident active in ${data.incident.room} at ${data.incident.building}.`)
  } else if (data.incident.state === 'resolved') {
    ariaParts.push(`Incident in ${data.incident.room} is resolved.`)
  }
  if (wifiActive) ariaParts.push(`Wi-Fi degraded near ${wifiIds.join(', ')}.`)
  if (rainLabel) ariaParts.push(`${rainLabel}.`)
  if (data.sessions.length > 0) {
    ariaParts.push(`${data.sessions.length} section in session: ${data.sessions.map(s => s.section).join(', ')}.`)
  }
  ariaParts.push(`Alex: ${data.route.label}, leave by ${data.route.leave_by}.`)
  if (data.move) ariaParts.push(`Room move to ${data.move.to}.`)

  return {
    nodes,
    edges,
    footprint,
    wifi,
    rainLabel,
    move,
    segments,
    alex,
    incident: {
      nodeId: incidentId,
      room: data.incident.room,
      at: data.incident.at,
      state: data.incident.state,
    },
    nowLabel,
    leaveBy,
    table,
    ariaLabel: ariaParts.join(' '),
    listRows: nodes.map(n => ({
      id: n.id,
      name: n.name,
      meta: `${n.id} · ${kindLabel(n.kind)}`,
      chips: n.chips,
    })),
  }
}

// ── Canvas ──────────────────────────────────────────────────────────────────

function MapCanvas({ model }: { model: MapModel }) {
  const rawId = useId()
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '')
  const dots = `${uid}-dots`
  const rain = `${uid}-rain`
  const wifiGrad = `${uid}-wifi`

  if (model.nodes.length === 0) {
    return (
      <div className="cm-map">
        <p className="cm-empty">No buildings are available in this projection.</p>
      </div>
    )
  }

  return (
    <div className="cm-map">
      <svg
        className="viz-svg cm-svg"
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <pattern id={dots} width="26" height="26" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.1" className="cm-dot" />
          </pattern>
          <pattern id={rain} width="18" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
            <line x1="3" y1="0" x2="3" y2="14" className="cm-rain-stripe" />
          </pattern>
          <radialGradient id={wifiGrad}>
            <stop offset="0" className="cm-wz-a" />
            <stop offset="1" className="cm-wz-b" />
          </radialGradient>
        </defs>

        {/* Canvas texture */}
        <rect width={VB_W} height={VB_H} fill={`url(#${dots})`} className="cm-bg" />

        {/* Campus footprint: padded convex hull, low fill + very thick rounded stroke */}
        {model.footprint && <path d={model.footprint} className="cm-footprint" />}

        {/* Weather layer */}
        {model.rainLabel && <rect width={VB_W} height={VB_H} fill={`url(#${rain})`} className="cm-rain" />}

        {/* Wi-Fi zone: warm translucent halo */}
        {model.wifi && (
          <g className="cm-wifi">
            <ellipse cx={model.wifi.cx} cy={model.wifi.cy} rx={model.wifi.rx} ry={model.wifi.ry} fill={`url(#${wifiGrad})`} />
            <ellipse cx={model.wifi.cx} cy={model.wifi.cy} rx={model.wifi.rx} ry={model.wifi.ry} className="cm-wifi-ring" />
            <text x={model.wifi.labelX} y={model.wifi.labelY} textAnchor="middle" className="cm-wifi-label">
              Wi-Fi degraded
            </text>
          </g>
        )}

        {/* Walking edges */}
        <g className="cm-edges">
          {model.edges.map(e => (
            <g key={e.key}>
              <line
                x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2}
                className={`cm-edge${e.covered ? ' cm-edge--covered' : ''}`}
              />
              {e.label && (
                <text x={e.lx} y={e.ly} textAnchor="middle" className="cm-edge-label">{e.label}</text>
              )}
            </g>
          ))}
        </g>

        {/* Room move from the incident room to the destination */}
        {model.move && (
          <g className="cm-move">
            <path d={model.move.d} className="cm-move-path" />
            <text x={model.move.lx} y={model.move.ly} textAnchor="middle" className="cm-move-label">
              {model.move.label}
            </text>
          </g>
        )}

        {/* Alex's route: solid up to route.done, faint beyond */}
        <g className="cm-route">
          {model.segments.map((s, i) => (
            <line
              key={i}
              x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
              className={`cm-route-line${s.done ? ' cm-route-line--done' : ' cm-route-line--todo'}`}
            />
          ))}
        </g>

        {/* Buildings */}
        <g className="cm-nodes">
          {model.nodes.map(n => (
            <g key={n.id} className={n.incident === 'active' ? `${n.kindCls} cm-node-g--incident` : n.kindCls}>
              <circle cx={n.cx} cy={n.cy} r={n.r + 7} className="cm-node-halo" />
              {n.incident === 'active' && (
                <g className="cm-incident">
                  <circle cx={n.cx} cy={n.cy} r={n.r + 5} className="cm-node-ring" />
                  <circle cx={n.cx} cy={n.cy} r={n.r + 5} className="cm-ripple cm-ripple-1" />
                  <circle cx={n.cx} cy={n.cy} r={n.r + 5} className="cm-ripple cm-ripple-2" />
                  <circle cx={n.cx} cy={n.cy} r={n.r + 5} className="cm-ripple cm-ripple-3" />
                </g>
              )}
              <circle cx={n.cx} cy={n.cy} r={n.r} className="cm-node" />
              <text x={n.cx} y={n.cy + 4.5} className="cm-node-id">{n.id}</text>
              <text x={n.cx} y={n.cy + n.r + 16} className="cm-node-name">{truncate(n.name, 24)}</text>

              {n.pills.map(p => (
                <g key={`${n.id}-${p.label}`} className="cm-pill-g">
                  <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.h / 2} className="cm-pill" />
                  <text x={p.tx} y={p.ty} className="cm-pill-label">{p.label}</text>
                </g>
              ))}

              {n.incident === 'active' && (
                <text x={n.cx + n.r + 8} y={n.cy - n.r - 4} className="cm-incident-label">
                  {model.incident.room} · {model.incident.at}
                </text>
              )}
              {n.incident === 'resolved' && (
                <g className="cm-check-g">
                  <circle cx={n.cx + n.r * 0.82} cy={n.cy - n.r * 0.82} r={9} className="cm-check-badge" />
                  <text x={n.cx + n.r * 0.82} y={n.cy - n.r * 0.82 + 4.2} className="cm-check">✓</text>
                </g>
              )}
            </g>
          ))}
        </g>

        {/* The student */}
        {model.alex && (
          <g className="cm-alex">
            <circle cx={model.alex.x} cy={model.alex.y} r={13} className="cm-alex-halo" />
            <circle cx={model.alex.x} cy={model.alex.y} r={7} className="cm-alex-dot" />
            <text
              x={model.alex.x + model.alex.dx}
              y={model.alex.ty}
              textAnchor={model.alex.anchor}
              className="cm-alex-label"
            >
              {model.alex.label}
            </text>
          </g>
        )}

        {/* Corner readouts */}
        <text x={24} y={30} className="cm-now">{model.nowLabel}</text>
        {model.rainLabel && <text x={24} y={50} className="cm-rain-note">{model.rainLabel}</text>}
        <text x={VB_W - 24} y={30} textAnchor="end" className="cm-leaveby">{model.leaveBy}</text>
      </svg>

      {/* Narrow containers: a building list with status chips instead of the SVG */}
      <div className="viz-map-list" aria-hidden="true">
        <p className="cm-list-now">{model.nowLabel} · {model.leaveBy}</p>
        <ul className="cm-list">
          {model.listRows.map(row => (
            <li className="cm-list-row" key={row.id}>
              <span className="cm-list-name">{row.name}</span>
              <span className="cm-list-meta">{row.meta}</span>
              <span className="cm-list-chips">
                {row.chips.map(chip => (
                  <span className={`cm-chip cm-chip--${chip.tone}`} key={chip.label}>{chip.label}</span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="viz-legend cm-legend">
        <span><i className="cm-sw cm-sw--class" aria-hidden="true" />Class in session</span>
        <span><i className="cm-sw cm-sw--incident" aria-hidden="true" />Incident</span>
        <span><i className="cm-sw cm-sw--wifi" aria-hidden="true" />Wi-Fi zone</span>
        <span><i className="cm-sw cm-sw--alex" aria-hidden="true" />Alex</span>
        <span><i className="cm-sw cm-sw--rain" aria-hidden="true" />Rain</span>
        <span><i className="cm-sw cm-sw--covered" aria-hidden="true" />Covered walkway</span>
        <span><i className="cm-sw cm-sw--nums" aria-hidden="true">6</i>Numbers = walking minutes</span>
      </div>
    </div>
  )
}

// ── Public component ────────────────────────────────────────────────────────

export function CampusMapViz() {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoTenant()}|${getDemoActor()}`
  const { data, loading, error } = useViz(getVizMap, refreshKey)
  const model = useMemo(() => (data ? buildModel(data) : null), [data])

  return (
    <VizFrame
      title="Campus map"
      tag="the campus is connected"
      description="Built from the campus's building coordinates and walking minutes. Incident, Wi-Fi zone, rain, Alex's route and where each class meets — live with the simulated clock."
      ariaLabel={model?.ariaLabel ?? 'Campus map'}
      table={model?.table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
      className="campus-map-viz"
    >
      {model && <MapCanvas model={model} />}
    </VizFrame>
  )
}

export default CampusMapViz
