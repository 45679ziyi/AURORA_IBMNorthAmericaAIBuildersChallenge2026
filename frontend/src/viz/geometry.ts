/**
 * Small, dependency-free geometry helpers for the AURORA visuals.
 *
 * Every function here is pure and deterministic so it can be unit-tested.
 * Components keep styling in CSS; only computed geometry uses inline styles.
 */

export interface Pt {
  x: number
  y: number
}

/** Map a value from one range to another (clamped). */
export function scaleLinear(
  domain: [number, number],
  range: [number, number],
): (v: number) => number {
  const [d0, d1] = domain
  const [r0, r1] = range
  const span = d1 - d0 || 1
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0)
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

/** Cubic bezier path from (x1,y1) to (x2,y2), control points on the mid-x axis. */
export function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`
}

/** Convex hull (monotone chain). Returns points in clockwise order. */
export function convexHull(points: Pt[]): Pt[] {
  const a = [...points].sort((u, v) => u.x - v.x || u.y - v.y)
  if (a.length <= 2) return a
  const cross = (o: Pt, u: Pt, v: Pt) => (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x)
  const lower: Pt[] = []
  for (const p of a) {
    while (lower.length > 1 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Pt[] = []
  for (const p of [...a].reverse()) {
    while (upper.length > 1 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

/** Closed path through the hull, padded by `pad` to suggest a footprint. */
export function hullPath(points: Pt[], pad = 0): string {
  if (points.length < 2) return ''
  const hull = convexHull(points)
  if (pad <= 0) return `M ${hull.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
  // Approximate padding by pushing each vertex away from the centroid.
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length
  const padded = hull.map(p => {
    const dx = p.x - cx
    const dy = p.y - cy
    const d = Math.hypot(dx, dy) || 1
    return { x: p.x + (dx / d) * pad, y: p.y + (dy / d) * pad }
  })
  return `M ${padded.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
}

/**
 * Place nodes on one lane so their boxes never overlap by less than `gap`.
 * `at(v)` maps the node time to an x; `width(v)` returns its box width.
 * Returns id → left edge x.
 */
export function laneLayout<T extends { id: string; t: number }>(
  nodes: T[],
  at: (t: number) => number,
  width: (n: T) => number,
  gap = 14,
): Record<string, number> {
  const sorted = [...nodes].sort((a, b) => a.t - b.t)
  const out: Record<string, number> = {}
  let last = -1e9
  let lastW = 0
  for (const n of sorted) {
    const need = last + lastW / 2 + width(n) / 2 + gap
    const x = Math.max(at(n.t), need)
    out[n.id] = x
    last = x
    lastW = width(n)
  }
  return out
}

/** Format minutes-of-day in the tenant clock. */
export function fmtMinutes(minute: number, clock: '12h' | '24h' = '12h'): string {
  const h = Math.floor(minute / 60) % 24
  const m = Math.round(minute % 60)
  if (clock === '24h') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  const ap = h < 12 ? 'AM' : 'PM'
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`
}

/** Interpolate a walking position along a straight building-to-building leg. */
export function routePosition(
  from: Pt,
  to: Pt,
  fraction: number,
): Pt {
  const f = clamp(fraction, 0, 1)
  return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f }
}

/**
 * Split `total` into proportional heights for a vertical stack.
 *
 * `gap` pixels are reserved between adjacent segments, so the sum of the
 * heights plus the gaps equals `total`. Zero (or negative) values get exactly
 * 0, and the last positive segment absorbs the rounding remainder so the
 * stack never leaves a sliver of unused space.
 */
export function stackHeights(values: number[], total: number, gap = 0): number[] {
  if (values.length === 0) return []
  const safe = values.map(v => (v > 0 ? v : 0))
  const sum = safe.reduce((s, v) => s + v, 0)
  if (sum <= 0 || total <= 0) return safe.map(() => 0)
  const usable = Math.max(0, total - gap * (safe.length - 1))
  const scale = usable / sum
  const out = safe.map(v => v * scale)
  const last = safe.reduce((idx, v, i) => (v > 0 ? i : idx), -1)
  if (last >= 0) {
    const others = out.reduce((s, h, i) => (i === last ? s : s + h), 0)
    out[last] = Math.max(0, usable - others)
  }
  return out
}

/** Ribbon path between two vertical stacks (Sankey-style). */
export function ribbonPath(
  x1: number,
  y1: number,
  h1: number,
  x2: number,
  y2: number,
  h2: number,
): string {
  const mx = (x1 + x2) / 2
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2} ` +
    `L ${x2} ${y2 + h2} C ${mx} ${y2 + h2}, ${mx} ${y1 + h1}, ${x1} ${y1 + h1} Z`
}
