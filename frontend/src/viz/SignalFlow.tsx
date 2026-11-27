/**
 * SignalFlow — "the product in 3 seconds".
 *
 * Campus feeds in, AURORA's reasoning ring, and three outcome buckets out.
 * Every number, label and reason is computed from GET /api/v1/viz/flow; the
 * moving dots are decorative only and the hidden table carries the same facts.
 *
 * Refetches whenever the virtual clock advances or the persona/tenant changes.
 */
import { useId } from 'react'
import type { CSSProperties } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import { useNow } from '../hooks/useNow'
import { formatTime } from '../lib/time'
import { getVizFlow, useViz } from './vizApi'
import { VizFrame, SimulationTag } from './VizFrame'
import type { VizTable } from './VizFrame'
import type { FlowData, FlowSignal } from './types'
import './SignalFlow.css'

type Outcome = FlowSignal['outcome']

/** Fixed UI copy for the three API outcome values (not simulated data). */
const OUTCOME_META: Record<Outcome, { label: string; short: string }> = {
  decision: { label: 'Needs your decision', short: 'Decision needed' },
  handled: { label: 'Handled for you', short: 'Handled' },
  filtered: { label: 'Filtered as not relevant', short: 'Filtered' },
}

const OUTCOMES: Outcome[] = ['decision', 'handled', 'filtered']

/** Layout constants in SVG user units (the viewBox is 1200 × 460). */
const VIEW_W = 1200
const VIEW_H = 460
const CORE = { x: 600, y: 230, r: 98 }
const ROW = { x: 22, w: 200, h: 36, step: 44 }
const BUCKET = {
  x: 922,
  w: 252,
  h: 112,
  cy: { decision: 94, handled: 230, filtered: 366 } satisfies Record<Outcome, number>,
}
/** A feed is "live" while one of its signals arrived within this many minutes. */
const LIVE_WINDOW_MIN = 30

interface Derived {
  feeds: string[]
  arrived: FlowSignal[]
  feedCount: Record<string, number>
  latestByFeed: Map<string, FlowSignal>
  latestByOutcome: Record<Outcome, FlowSignal | null>
  pulses: FlowSignal[]
  nowMinute: number | null
  total: number
}

/** Parse the API's minute-of-day clock ("19:58") into minutes. */
function hhmmToMinutes(value: string | undefined): number | null {
  if (!value) return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/**
 * Everything the drawing needs, derived once per render.
 *
 * The endpoint returns the whole day's feed plus the arrived counts; only the
 * signals whose minute is at or before `now` have actually arrived, exactly as
 * the backend computes `counts.processed`.
 */
function derive(data: FlowData): Derived {
  const nowMinute = hhmmToMinutes(data.now)
  const arrived = data.signals.filter(s => nowMinute === null || s.minute <= nowMinute)
  const feeds = data.feeds.length > 0
    ? data.feeds
    : Array.from(new Set(data.signals.map(s => s.feed)))

  const feedCount: Record<string, number> = {}
  for (const feed of feeds) feedCount[feed] = 0

  const latestByFeed = new Map<string, FlowSignal>()
  const latestByOutcome: Record<Outcome, FlowSignal | null> = {
    decision: null,
    handled: null,
    filtered: null,
  }
  for (const signal of arrived) {
    feedCount[signal.feed] = (feedCount[signal.feed] ?? 0) + 1
    latestByFeed.set(signal.feed, signal)
    latestByOutcome[signal.outcome] = signal
  }

  // Decorative pulses: one per feed that has delivered, most recent three.
  const pulses = [...latestByFeed.values()]
    .sort((a, b) => a.minute - b.minute)
    .slice(-3)

  return {
    feeds,
    arrived,
    feedCount,
    latestByFeed,
    latestByOutcome,
    pulses,
    nowMinute,
    total: data.signals.length,
  }
}

interface FlowDrawingProps {
  data: FlowData
  derived: Derived
}

function FlowDrawing({ data, derived }: FlowDrawingProps) {
  const rawId = useId()
  const uid = `sf-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const edgeGradientId = `${uid}-edge`

  const { feeds, feedCount, latestByFeed, latestByOutcome, pulses, nowMinute, total } = derived
  const { counts } = data

  // Lay the feeds out symmetrically around the core, whatever the API sends.
  const rows = Math.max(1, feeds.length)
  const rowStep = Math.min(ROW.step, (VIEW_H - 72) / Math.max(1, rows - 1))
  const firstRowY = CORE.y - ((rows - 1) * rowStep) / 2
  const rowY = (index: number) => firstRowY + index * rowStep

  const lastKnownMinute = nowMinute ?? 24 * 60
  const isLive = (signal: FlowSignal | undefined) =>
    signal !== undefined && lastKnownMinute - signal.minute <= LIVE_WINDOW_MIN

  const feedStartX = ROW.x + ROW.w + 10
  const coreLeftX = CORE.x - CORE.r + 10
  const coreRightX = CORE.x + CORE.r - 10
  const bucketEndX = BUCKET.x - 4

  const feedPath = (y: number) =>
    `M ${feedStartX} ${y} C 380 ${y}, 430 ${CORE.y}, ${coreLeftX} ${CORE.y}`

  const outPath = (cy: number) =>
    `M ${coreRightX} ${CORE.y} C 792 ${CORE.y}, 840 ${cy}, ${bucketEndX} ${cy}`

  // One continuous guide per pulse: feed → core → the matching bucket.
  const journeyPath = (y: number, cy: number) =>
    `${feedPath(y)} L ${coreRightX} ${CORE.y} C 792 ${CORE.y}, 840 ${cy}, ${bucketEndX} ${cy}`

  const processedFraction = total > 0 ? counts.processed / total : 0
  const outcomeFraction = (value: number) => (counts.processed > 0 ? value / counts.processed : 0)

  const kpis: { key: string; label: string; value: number; fraction: number }[] = [
    { key: 'processed', label: 'Processed', value: counts.processed, fraction: processedFraction },
    { key: 'decision', label: 'Decisions', value: counts.decision, fraction: outcomeFraction(counts.decision) },
    { key: 'handled', label: 'Handled', value: counts.handled, fraction: outcomeFraction(counts.handled) },
    { key: 'filtered', label: 'Filtered', value: counts.filtered, fraction: outcomeFraction(counts.filtered) },
  ]

  return (
    <>
      <svg
        className="sf-svg viz-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={edgeGradientId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" className="sf-edge-stop sf-edge-stop--from" />
            <stop offset="100%" className="sf-edge-stop sf-edge-stop--to" />
          </linearGradient>
        </defs>

        {/* Faint feed → core links. */}
        {feeds.map((feed, index) => {
          const latest = latestByFeed.get(feed)
          const live = isLive(latest)
          const count = feedCount[feed] ?? 0
          return (
            <path
              key={`link-${feed}`}
              d={feedPath(rowY(index))}
              className={
                'sf-link' +
                (count > 0 ? ' sf-link--active' : '') +
                (live ? ' sf-link--live' : '')
              }
              fill="none"
              stroke={`url(#${edgeGradientId})`}
              aria-hidden="true"
            />
          )
        })}

        {/* Core → outcome bucket links. */}
        {OUTCOMES.map(outcome => (
          <path
            key={`out-${outcome}`}
            d={outPath(BUCKET.cy[outcome])}
            className={`sf-out-link sf-out-link--${outcome}`}
            fill="none"
            aria-hidden="true"
          />
        ))}

        {/* Left: feed rows. */}
        {feeds.map((feed, index) => {
          const y = rowY(index)
          const count = feedCount[feed] ?? 0
          const latest = latestByFeed.get(feed)
          const live = isLive(latest)
          const dotClass = latest ? `sf-dot sf-dot--${latest.outcome}` : 'sf-dot'
          return (
            <g
              key={`feed-${feed}`}
              className={
                'sf-feed' +
                (count > 0 ? ' sf-feed--active' : '') +
                (live ? ' sf-feed--live' : '')
              }
            >
              <rect
                x={ROW.x}
                y={y - ROW.h / 2}
                width={ROW.w}
                height={ROW.h}
                rx={11}
                className="sf-feed-row"
              />
              <circle cx={ROW.x + 22} cy={y} r={4.5} className={dotClass} />
              <text x={ROW.x + 36} y={y + 4.5} className="sf-feed-name">{feed}</text>
              <text x={ROW.x + ROW.w - 14} y={y + 4.5} className="sf-feed-count" textAnchor="end">
                {count}
              </text>
            </g>
          )
        })}

        {/* Decorative pulses — information never depends on them. */}
        {pulses.map((signal, index) => {
          const feedIndex = Math.max(0, feeds.indexOf(signal.feed))
          const y = rowY(feedIndex)
          const cy = BUCKET.cy[signal.outcome]
          const delay = `${(index * 1.4).toFixed(1)}s`
          return (
            <circle
              key={`pulse-${signal.id}`}
              cx={0}
              cy={0}
              r={6}
              className={`sf-pulse sf-pulse--${signal.outcome}`}
              style={
                {
                  '--sf-path': `path("${journeyPath(y, cy)}")`,
                  '--sf-delay': delay,
                } as CSSProperties
              }
              aria-hidden="true"
            />
          )
        })}

        {/* Centre: the AURORA ring. */}
        <g className="sf-core">
          <circle className="sf-core-halo" cx={CORE.x} cy={CORE.y} r={CORE.r + 10} />
          <circle className="sf-core-disc" cx={CORE.x} cy={CORE.y} r={CORE.r} />
          <g className="sf-ring sf-ring--outer">
            <circle
              className="sf-ring-line"
              cx={CORE.x}
              cy={CORE.y}
              r={CORE.r - 10}
            />
          </g>
          <g className="sf-ring sf-ring--inner">
            <circle
              className="sf-ring-seg"
              cx={CORE.x}
              cy={CORE.y}
              r={CORE.r - 26}
            />
          </g>
          <text className="sf-core-num" x={CORE.x} y={CORE.y - 4}>
            {counts.processed}
          </text>
          <text className="sf-core-cap" x={CORE.x} y={CORE.y + 22}>
            signals processed
          </text>
          <text className="sf-core-sub" x={CORE.x} y={CORE.y + 44}>
            AURORA reasoning
          </text>
        </g>

        {/* Right: the three outcome buckets. */}
        {OUTCOMES.map(outcome => {
          const meta = OUTCOME_META[outcome]
          const cy = BUCKET.cy[outcome]
          const latest = latestByOutcome[outcome]
          return (
            <g key={`bucket-${outcome}`} className={`sf-bucket sf-bucket--${outcome}`}>
              <rect
                x={BUCKET.x}
                y={cy - BUCKET.h / 2}
                width={BUCKET.w}
                height={BUCKET.h}
                rx={16}
                className="sf-bucket-box"
              />
              <text x={BUCKET.x + 22} y={cy - 30} className="sf-bucket-label">{meta.label}</text>
              <text x={BUCKET.x + 22} y={cy + 8} className="sf-bucket-count">{counts[outcome]}</text>
              {latest ? (
                <>
                  <text x={BUCKET.x + 22} y={cy + 32} className="sf-bucket-latest">
                    {truncate(latest.label, 30)}
                  </text>
                  <text x={BUCKET.x + 22} y={cy + 48} className="sf-bucket-reason">
                    {truncate(latest.reason, 44)}
                  </text>
                </>
              ) : (
                <text x={BUCKET.x + 22} y={cy + 32} className="sf-bucket-latest sf-bucket-empty">
                  Nothing yet today
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {/* Compact phone layout: feeds above, three buckets below (the brief's
          responsive variant). Hidden on desktop; the SVG is hidden on phones. */}
      <div className="sf-mobile" aria-hidden="true">
        <ul className="sf-mobile-feeds">
          {feeds.map(feed => (
            <li key={feed}>
              <span>{feed}</span>
              <b>{feedCount[feed] ?? 0}</b>
            </li>
          ))}
        </ul>
        <div className="sf-mobile-buckets">
          {OUTCOMES.map(outcome => (
            <div key={outcome} className={`sf-mobile-bucket sf-mobile-${outcome}`}>
              <span className="sf-mobile-label">{OUTCOME_META[outcome].short}</span>
              <span className="sf-mobile-count">{counts[outcome]}</span>
              <span className="sf-mobile-latest">
                {latestByOutcome[outcome]?.label ?? 'Nothing yet today'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* KPI strip: values plus drawn bar widths. */}
      <div className="sf-kpi">
        <div className="sf-kpi-head">
          <span className="sf-kpi-title">Today at a glance</span>
          <span className="sf-kpi-note">
            {data.now_iso ? `as of ${formatTime(data.now_iso)} · ` : ''}from this simulated day
          </span>
        </div>
        <div className="sf-kpi-grid">
          {kpis.map(kpi => (
            <div
              key={kpi.key}
              className={`sf-kpi-item sf-kpi-item--${kpi.key}`}
              style={{ '--sf-frac': String(kpi.fraction) } as CSSProperties}
            >
              <span className="sf-kpi-label">{kpi.label}</span>
              <span className="sf-kpi-value">{kpi.value}</span>
              <span className="sf-kpi-track" aria-hidden="true">
                <span className="sf-kpi-fill" />
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="viz-legend sf-legend">
        <span className="sf-c-decision"><i aria-hidden="true" />Needs your decision</span>
        <span className="sf-c-handled"><i aria-hidden="true" />Handled for you</span>
        <span className="sf-c-filtered"><i aria-hidden="true" />Filtered as not relevant</span>
      </div>
    </>
  )
}

/** Build the visually hidden table — one row per arrived signal. */
function buildTable(data: FlowData, derived: Derived): VizTable {
  return {
    caption: `Signals AURORA processed on the simulated day for ${getDemoTenant()}`,
    columns: ['Time', 'Feed', 'Signal', 'Outcome', 'Reason'],
    rows: derived.arrived.map(signal => [
      formatTime(signal.at_iso),
      signal.feed,
      signal.label,
      OUTCOME_META[signal.outcome].short,
      signal.reason,
    ]),
  }
}

function buildAriaLabel(data: FlowData, derived: Derived): string {
  const feedSummary = derived.feeds
    .map(feed => `${feed} ${derived.feedCount[feed] ?? 0}`)
    .join(', ')
  return (
    `Signal flow for the ${getDemoTenant()} simulated day` +
    (data.now_iso ? `, as of ${formatTime(data.now_iso)}` : '') +
    `: ${data.counts.processed} of ${derived.total} signals processed by AURORA. ` +
    `${data.counts.decision} need your decision, ` +
    `${data.counts.handled} handled for you, ` +
    `${data.counts.filtered} filtered as not relevant. ` +
    `Signals by feed: ${feedSummary}.`
  )
}

export function SignalFlow() {
  const { simState } = useNow()
  // Refetch when the virtual clock advances or the persona/tenant changes.
  const refreshKey =
    `${simState?.virtual_now ?? 'static'}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(getVizFlow, refreshKey)

  const derived = data ? derive(data) : null
  const table = data && derived ? buildTable(data, derived) : undefined
  const ariaLabel = data && derived
    ? buildAriaLabel(data, derived)
    : 'Signal flow from campus feeds through AURORA on the simulated day.'
  // Keep the last projection on screen while a clock/persona refetch is in
  // flight; only the very first load shows the loading state (no flicker).
  const showLoading = loading && !data

  return (
    <VizFrame
      title="Signal flow"
      tag="the product in 3 seconds"
      description="Campus feeds in, a few decisions out. Most signals are handled or filtered without bothering anyone — computed live from the simulated day."
      ariaLabel={ariaLabel}
      table={table}
      loading={showLoading}
      error={error}
      action={<SimulationTag />}
      className="signal-flow"
    >
      {data && derived ? <FlowDrawing data={data} derived={derived} /> : null}
    </VizFrame>
  )
}
