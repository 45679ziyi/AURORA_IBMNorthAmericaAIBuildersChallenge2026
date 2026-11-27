import { describe, expect, it } from 'vitest'
import {
  bezierPath,
  convexHull,
  fmtMinutes,
  hullPath,
  laneLayout,
  ribbonPath,
  routePosition,
  scaleLinear,
  stackHeights,
} from './geometry'
import type { Pt } from './geometry'

/** Point on segment ab, with a small tolerance for float error. */
function onSegment(p: Pt, a: Pt, b: Pt): boolean {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
  if (Math.abs(cross) > 1e-9) return false
  return (
    p.x >= Math.min(a.x, b.x) - 1e-9 &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    p.y >= Math.min(a.y, b.y) - 1e-9 &&
    p.y <= Math.max(a.y, b.y) + 1e-9
  )
}

/** True when p is a hull vertex, lies on a hull edge, or is inside it. */
function isContained(poly: Pt[], p: Pt): boolean {
  if (poly.some(q => q.x === p.x && q.y === p.y)) return true
  for (let i = 0; i < poly.length; i++) {
    if (onSegment(p, poly[i], poly[(i + 1) % poly.length])) return true
  }
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x
    const yi = poly[i].y
    const xj = poly[j].x
    const yj = poly[j].y
    const crossesRay = yi > p.y !== yj > p.y
    if (crossesRay && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Deterministic LCG so the hull test is broad but never flaky. */
function makePoints(n: number): Pt[] {
  let seed = 42
  const next = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  return Array.from({ length: n }, () => ({
    x: Math.round(next() * 1000) / 10,
    y: Math.round(next() * 1000) / 10,
  }))
}

const TRIANGLE: Pt[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 40, y: 80 },
]

const SQUARE: Pt[] = [
  { x: 10, y: 10 },
  { x: 90, y: 10 },
  { x: 90, y: 60 },
  { x: 10, y: 60 },
  { x: 50, y: 30 },
  { x: 90, y: 35 },
]

describe('scaleLinear', () => {
  it('maps both endpoints exactly and the midpoint linearly', () => {
    const scale = scaleLinear([0, 100], [20, 220])
    expect(scale(0)).toBe(20)
    expect(scale(100)).toBe(220)
    expect(scale(50)).toBe(120)
  })

  it('handles an inverted range', () => {
    const scale = scaleLinear([0, 10], [100, 0])
    expect(scale(0)).toBe(100)
    expect(scale(10)).toBe(0)
    expect(scale(5)).toBe(50)
  })
})

describe('convexHull', () => {
  it('works for three points', () => {
    const hull = convexHull(TRIANGLE)
    expect(hull).toHaveLength(3)
    for (const p of TRIANGLE) expect(isContained(hull, p)).toBe(true)
  })

  it('contains every input point, including interior and edge points', () => {
    const hull = convexHull(SQUARE)
    expect(hull.length).toBeGreaterThanOrEqual(3)
    for (const p of SQUARE) expect(isContained(hull, p)).toBe(true)
  })

  it('contains every point of a larger deterministic cloud', () => {
    const points = makePoints(25)
    const hull = convexHull(points)
    expect(hull.length).toBeGreaterThanOrEqual(3)
    for (const p of points) expect(isContained(hull, p)).toBe(true)
  })
})

describe('hullPath', () => {
  it('is a closed, non-empty path for three points', () => {
    const path = hullPath(TRIANGLE)
    expect(path.length).toBeGreaterThan(0)
    expect(path.startsWith('M ')).toBe(true)
    expect(path.endsWith(' Z')).toBe(true)
    expect(path).toContain(' L ')
  })

  it('stays closed when padded', () => {
    const path = hullPath(SQUARE, 6)
    expect(path.startsWith('M ')).toBe(true)
    expect(path.endsWith(' Z')).toBe(true)
  })
})

describe('laneLayout', () => {
  interface LaneNode {
    id: string
    t: number
    w: number
  }

  const nodes: LaneNode[] = [
    { id: 'a', t: 0, w: 90 },
    { id: 'b', t: 0, w: 60 },
    { id: 'c', t: 1, w: 120 },
    { id: 'd', t: 2.5, w: 40 },
    { id: 'e', t: 2.5, w: 60 },
  ]

  it('places every node and keeps boxes at least 14 px apart', () => {
    const xs = laneLayout(nodes, t => 100 + t * 120, n => n.w, 14)
    for (const n of nodes) expect(xs[n.id]).toBeTypeOf('number')

    const sorted = [...nodes].sort((p, q) => p.t - q.t)
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]
      const cur = sorted[i]
      expect(xs[prev.id] + prev.w / 2 + 14).toBeLessThanOrEqual(
        xs[cur.id] - cur.w / 2,
      )
    }
  })

  it('honours the default 14 px gap', () => {
    const xs = laneLayout(nodes, t => 100 + t * 120, n => n.w)
    const sorted = [...nodes].sort((p, q) => p.t - q.t)
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]
      const cur = sorted[i]
      expect(xs[prev.id] + prev.w / 2 + 14).toBeLessThanOrEqual(
        xs[cur.id] - cur.w / 2,
      )
    }
  })
})

describe('ribbonPath', () => {
  it('starts at the first stack and closes the shape', () => {
    const path = ribbonPath(10, 20, 8, 200, 50, 12)
    expect(path.startsWith('M 10 20')).toBe(true)
    expect(path.trim().endsWith('Z')).toBe(true)
    expect(path).toContain('L 200 62')
  })
})

describe('routePosition', () => {
  const from: Pt = { x: 0, y: 0 }
  const to: Pt = { x: 100, y: 50 }

  it('returns the endpoints at 0 and 1', () => {
    expect(routePosition(from, to, 0)).toEqual(from)
    expect(routePosition(from, to, 1)).toEqual(to)
  })

  it('is continuous at the midpoint', () => {
    expect(routePosition(from, to, 0.5)).toEqual({ x: 50, y: 25 })
  })

  it('clamps fractions outside 0..1', () => {
    expect(routePosition(from, to, -1)).toEqual(from)
    expect(routePosition(from, to, 2)).toEqual(to)
  })
})

describe('fmtMinutes', () => {
  it('formats 12-hour clock times', () => {
    expect(fmtMinutes(740)).toBe('12:20 PM')
    expect(fmtMinutes(815)).toBe('1:35 PM')
    expect(fmtMinutes(0)).toBe('12:00 AM')
    expect(fmtMinutes(720)).toBe('12:00 PM')
  })

  it('formats 24-hour clock times', () => {
    expect(fmtMinutes(740, '24h')).toBe('12:20')
    expect(fmtMinutes(815, '24h')).toBe('13:35')
    expect(fmtMinutes(0, '24h')).toBe('00:00')
  })
})

describe('bezierPath', () => {
  it('starts at (x1, y1) and ends at (x2, y2)', () => {
    const path = bezierPath(10, 20, 110, 80)
    expect(path.startsWith('M 10 20')).toBe(true)
    expect(path.endsWith('110 80')).toBe(true)
    expect(path).toContain(' C ')
  })
})

describe('stackHeights', () => {
  const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0)

  it('sums to the total with no gap', () => {
    const heights = stackHeights([30, 30, 40], 100)
    expect(sum(heights)).toBeCloseTo(100, 2)
  })

  it('keeps each height proportional and absorbs rounding in the last value', () => {
    const heights = stackHeights([1, 1, 1], 100)
    expect(sum(heights)).toBeCloseTo(100, 5)
    expect(heights[0]).toBeCloseTo(100 / 3, 5)
    expect(heights[1]).toBeCloseTo(100 / 3, 5)
    expect(heights[2]).toBeCloseTo(100 / 3, 5)
  })

  it('gives zero-values exactly zero even when last', () => {
    expect(stackHeights([10, 0, 30], 80)).toEqual([20, 0, 60])
    expect(stackHeights([10, 30, 0, 20], 60)).toEqual([10, 30, 0, 20])
  })

  it('reserves the gap between segments', () => {
    const heights = stackHeights([10, 10, 10], 100, 10)
    expect(sum(heights) + 20).toBeCloseTo(100, 5)
  })

  it('is empty for no values and zero for an all-zero stack', () => {
    expect(stackHeights([], 100)).toEqual([])
    expect(stackHeights([0, 0], 100)).toEqual([0, 0])
  })
})
