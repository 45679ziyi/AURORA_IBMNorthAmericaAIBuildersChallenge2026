/**
 * WhyPath — one decision drawn as a node-link path instead of a paragraph.
 *
 * Draws GET /viz/why/{eventId}: person → section → room → incident, with the
 * API's relationship label on every edge and its one-line sentence beneath.
 * The graph is presentational: kind colours come from design tokens, geometry
 * is computed here, and a hidden table carries the same edges for AT.
 *
 * `compact` is the drawer variant: no VizFrame header, but still a labelled
 * role="img" canvas and the same hidden table.
 */
import { useId, useMemo } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import { useNow } from '../hooks/useNow'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import { getVizWhy, useViz } from './vizApi'
import type { WhyData, WhyNode } from './types'
import './WhyPath.css'

// ── Geometry (viewBox units; the SVG scales to its container) ────────────────
const NODE_W = 70
const NODE_H = 44
const NODE_TOP = 40
const NODE_CY = NODE_TOP + NODE_H / 2
const EDGE_GAP = 54
const MARGIN_X = 8
const BASE_H = 96
const LONG_EDGE_Y = 96
const LONG_EDGE_H = BASE_H + 28

/** Kind → token tone. Unknown kinds fall back to the muted token. */
function toneOf(kind: string): string {
  switch (kind.toLowerCase()) {
    case 'person': return 'dawn'
    case 'section': return 'violet'
    case 'room': return 'amber'
    case 'incident': return 'red'
    default: return 'muted'
  }
}

function ellipsize(text: string, maxChars: number): string {
  return text.length <= maxChars ? text : `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

/** Wrap a label onto at most two short lines; overflow clips the rest so the
 * drawing always stays inside its box. */
function wrapLabel(label: string, maxChars: number): string[] {
  const words = label.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (!current || candidate.length <= maxChars) {
      current = candidate
      continue
    }
    lines.push(current)
    current = word
  }
  lines.push(current)
  if (lines.length <= 2) return lines.map(line => ellipsize(line, maxChars))
  return [ellipsize(lines[0], maxChars), ellipsize(lines.slice(1).join(' '), maxChars)]
}

function uniqueKinds(nodes: WhyNode[]): string[] {
  const seen = new Set<string>()
  const kinds: string[] = []
  for (const node of nodes) {
    if (seen.has(node.kind)) continue
    seen.add(node.kind)
    kinds.push(node.kind)
  }
  return kinds
}

// ── Drawing ──────────────────────────────────────────────────────────────────

function WhyGraph({ data }: { data: WhyData }) {
  const markerId = `wp-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const nodes = data.nodes
  const nodeCount = nodes.length
  const kinds = uniqueKinds(nodes)

  const viewW = MARGIN_X * 2 + nodeCount * NODE_W + Math.max(0, nodeCount - 1) * EDGE_GAP
  const indexOf = new Map<string, number>()
  nodes.forEach((node, index) => indexOf.set(node.id, index))

  const nodeLeft = (index: number) => MARGIN_X + index * (NODE_W + EDGE_GAP)
  const nodeRight = (index: number) => nodeLeft(index) + NODE_W

  const edges = data.edges.map(([from, to], index) => {
    const a = indexOf.get(from)
    const b = indexOf.get(to)
    if (a === undefined || b === undefined) return null
    const forward = a < b
    const adjacent = Math.abs(a - b) === 1
    const label = data.edge_labels[index] ?? ''
    if (adjacent) {
      return {
        key: `${from}-${to}-${index}`,
        x1: forward ? nodeRight(a) + 6 : nodeLeft(a) - 6,
        x2: forward ? nodeLeft(b) - 7 : nodeRight(b) + 7,
        y1: NODE_CY,
        y2: NODE_CY,
        labelX: (forward ? nodeRight(a) + nodeLeft(b) : nodeRight(b) + nodeLeft(a)) / 2,
        labelY: 30,
        label,
        maxChars: 11,
        long: false,
      }
    }
    // Non-adjacent edge: route beneath the row so it never crosses a node.
    return {
      key: `${from}-${to}-${index}`,
      x1: nodeLeft(a) + NODE_W / 2,
      x2: nodeLeft(b) + NODE_W / 2,
      y1: LONG_EDGE_Y,
      y2: LONG_EDGE_Y,
      labelX: (nodeLeft(a) + nodeLeft(b)) / 2 + NODE_W / 2,
      labelY: LONG_EDGE_Y + 12,
      label,
      maxChars: 24,
      long: true,
    }
  }).filter((edge): edge is NonNullable<typeof edge> => edge !== null)

  const hasLongEdge = edges.some(edge => edge.long)
  const viewH = hasLongEdge ? LONG_EDGE_H : BASE_H

  return (
    <>
      {kinds.length > 0 && (
        <div className="wp-kinds" aria-hidden="true">
          {kinds.map(kind => (
            <span className="wp-kind" key={kind}>
              <i className={`wp-swatch wp-swatch-${toneOf(kind)}`} />
              {kind}
            </span>
          ))}
        </div>
      )}

      <svg
        className="wp-svg"
        viewBox={`0 0 ${viewW} ${viewH}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 8 8"
            refX={7}
            refY={4}
            markerWidth={6}
            markerHeight={6}
            orient="auto"
          >
            <path className="wp-arrow-head" d="M0 0L8 4L0 8z" />
          </marker>
        </defs>

        {edges.map(edge => {
          const labelLines = wrapLabel(edge.label, edge.maxChars)
          return (
            <g key={edge.key}>
              <line
                className={`wp-edge${edge.long ? ' wp-edge-long' : ''}`}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                markerEnd={`url(#${markerId})`}
              />
              {labelLines.map((line, lineIndex) => (
                <text
                  key={lineIndex}
                  className="wp-edge-label"
                  x={edge.labelX}
                  y={edge.labelY - (labelLines.length - 1 - lineIndex) * 9}
                  textAnchor="middle"
                >
                  {line}
                </text>
              ))}
            </g>
          )
        })}

        {nodes.map((node, index) => {
          const x = nodeLeft(index)
          const lines = wrapLabel(node.label, 10)
          const lineYs = lines.length > 1
            ? [NODE_CY - 4, NODE_CY + 9]
            : [NODE_CY + 3.5]
          return (
            <g key={node.id} className={`wp-node-group wp-node-${toneOf(node.kind)}`}>
              <title>{`${node.label} (${node.kind})`}</title>
              <rect
                className="wp-node"
                x={x}
                y={NODE_TOP}
                width={NODE_W}
                height={NODE_H}
                rx={12}
              />
              {lines.map((line, lineIndex) => (
                <text
                  key={lineIndex}
                  className="wp-node-label"
                  x={x + NODE_W / 2}
                  y={lineYs[lineIndex]}
                  textAnchor="middle"
                >
                  {line}
                </text>
              ))}
            </g>
          )
        })}
      </svg>
    </>
  )
}

// ── Accessible equivalents ───────────────────────────────────────────────────

function whyAriaLabel(data: WhyData | null): string {
  if (!data) return 'Why this decision'
  const nodes = data.nodes
    .map(node => `${node.label} (${node.kind})`)
    .join('; ')
  const edges = data.edges
    .map(([from, to], index) => {
      const source = data.nodes.find(node => node.id === from)?.label ?? from
      const target = data.nodes.find(node => node.id === to)?.label ?? to
      const label = data.edge_labels[index] ?? 'related to'
      return `${source} ${label} ${target}`
    })
    .join('; ')
  return [
    `Why this: ${data.text}.`,
    nodes ? `Nodes: ${nodes}.` : null,
    edges ? `Edges: ${edges}.` : null,
    data.note,
  ].filter(Boolean).join(' ')
}

function whyTable(data: WhyData): VizTable {
  const labelOf = (id: string) => {
    const node = data.nodes.find(item => item.id === id)
    return node ? `${node.label} (${node.kind})` : id
  }
  const rows: (string | number)[][] = data.edges.length > 0
    ? data.edges.map(([from, to], index) => [
        labelOf(from),
        data.edge_labels[index] ?? '',
        labelOf(to),
      ])
    : data.nodes.map(node => [`${node.label} (${node.kind})`, '', ''])
  return {
    caption: [data.text, data.note].filter(Boolean).join(' '),
    columns: ['From', 'Relationship', 'To'],
    rows,
  }
}

// ── Public component ─────────────────────────────────────────────────────────

export interface WhyPathProps {
  eventId?: string
  compact?: boolean
  className?: string
}

export function WhyPath({ eventId = 'incident', compact = false, className }: WhyPathProps) {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(() => getVizWhy(eventId), refreshKey)

  const ariaLabel = useMemo(() => whyAriaLabel(data), [data])
  const table = useMemo(() => (data ? whyTable(data) : undefined), [data])

  if (compact) {
    return (
      <figure className={`wp-compact${className ? ` ${className}` : ''}`}>
        {loading && <p className="wp-state" role="status">Loading the path…</p>}
        {!loading && error && (
          <p className="wp-state wp-state-error" role="alert">
            This why-path could not be computed for the current role. {error}
          </p>
        )}
        {!loading && !error && data && (
          <>
            <div className="wp-canvas" role="img" aria-label={ariaLabel}>
              <WhyGraph data={data} />
            </div>
            <p className="wp-path-text">{data.text}</p>
          </>
        )}
        {!loading && !error && !data && (
          <p className="wp-state">No path recorded for this event.</p>
        )}
        {!loading && !error && data && table && (
          <table className="viz-sr-table">
            <caption>{table.caption}</caption>
            <thead>
              <tr>{table.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => cellIndex === 0
                    ? <th key={cellIndex} scope="row">{cell}</th>
                    : <td key={cellIndex}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </figure>
    )
  }

  return (
    <VizFrame
      className={`why-path${className ? ` ${className}` : ''}`}
      title="Why this"
      tag="the chain behind it"
      description={data?.note}
      ariaLabel={ariaLabel}
      table={table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
    >
      {data && (
        <>
          <WhyGraph data={data} />
          <p className="wp-path-text">{data.text}</p>
        </>
      )}
    </VizFrame>
  )
}

export default WhyPath
