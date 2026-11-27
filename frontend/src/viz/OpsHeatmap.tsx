/**
 * OpsHeatmap — the operations heatmap projection from GET /viz/heatmap.
 *
 * Buildings are rows, the campus day 08:00–20:00 is the columns, and each
 * cell's teal intensity is the simulated temperature between the payload's
 * `min` and `max`. The cooling-fault cell is outlined in red and carries a
 * "!" glyph plus a diagonal tick, so the anomaly never rests on color alone.
 * The same numbers are in the hidden table; the frontend computes no readings.
 */
import { Fragment, useMemo } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import { useNow } from '../hooks/useNow'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import { getVizHeatmap, useViz } from './vizApi'
import type { HeatmapCell, HeatmapData } from './types'
import './OpsHeatmap.css'

const DASH = '—'

const METRIC_LABELS: Record<string, string> = {
  temperature_c: 'building temperature',
  occupancy: 'occupancy',
}

interface Row {
  id: string
  name: string
  cells: (HeatmapCell | null)[]
}

interface Model {
  hours: string[]
  rows: Row[]
  nowHour: string | null
  min: number
  span: number
  ariaLabel: string
  table: VizTable
}

function metricLabel(metric: string): string {
  return METRIC_LABELS[metric] ?? metric.replace(/_/g, ' ')
}

function buildModel(data: HeatmapData): Model {
  // The payload is flat; index it so the grid never depends on array order.
  const byLabel = new Map<string, HeatmapCell>()
  const byHour = new Map<string, HeatmapCell>()
  for (const cell of data.cells) {
    byLabel.set(`${cell.building}|${cell.hour_label}`, cell)
    byHour.set(`${cell.building}|${cell.hour}`, cell)
  }

  const rows: Row[] = data.buildings.map(building => ({
    id: building.id,
    name: building.name,
    cells: data.hours.map(label => {
      const match = byLabel.get(`${building.id}|${label}`)
        ?? byHour.get(`${building.id}|${Number.parseInt(label, 10)}`)
      return match ?? null
    }),
  }))

  // The hours are zero-padded HH:MM, so a lexical compare finds the hour
  // that contains the virtual clock.
  const nowHour = [...data.hours].reverse().find(hour => hour <= data.now) ?? null
  const anomalies = data.cells.filter(cell => cell.anomaly)
  const nameById = new Map(data.buildings.map(b => [b.id, b.name]))

  const anomalyText = anomalies.length
    ? `Anomaly: ${anomalies.map(cell => {
        const name = nameById.get(cell.building) ?? cell.building
        const label = data.anomaly_label ? `, ${data.anomaly_label}` : ''
        return `${name} at ${cell.hour_label} (${cell.value.toFixed(1)} ${data.unit}${label})`
      }).join('; ')}.`
    : 'No anomaly in this window.'

  const first = data.hours[0] ?? ''
  const last = data.hours[data.hours.length - 1] ?? ''
  const ariaLabel =
    `Operations heatmap, synthetic ${metricLabel(data.metric)} in ${data.unit}: ` +
    `${rows.length} buildings by ${data.hours.length} hours, ${first} to ${last}, ` +
    `as of ${data.now}. Values range ${data.min.toFixed(1)} to ${data.max.toFixed(1)} ` +
    `${data.unit}. ${anomalyText}`

  const table: VizTable = {
    caption:
      `synthetic ${metricLabel(data.metric)} in ${data.unit} by hour, as of ${data.now}: ` +
      `one row per building, one column per hour. ${anomalyText}`,
    columns: ['Building', ...data.hours],
    rows: rows.map(row => [
      row.name,
      ...row.cells.map(cell => (cell ? cell.value.toFixed(1) : DASH)),
    ]),
  }

  return {
    hours: data.hours,
    rows,
    nowHour,
    min: data.min,
    span: data.max - data.min || 1,
    ariaLabel,
    table,
  }
}

/** 0–1 position of a reading between the payload's min and max. */
function level(cell: HeatmapCell | null, model: Model): number {
  if (!cell) return 0
  return Math.max(0, Math.min(1, (cell.value - model.min) / model.span))
}

/**
 * Arrow keys scroll the grid. `preventDefault()` also stops the presenter's
 * global ArrowRight shortcut from jumping the virtual clock while the grid has
 * focus, which would otherwise hijack the only keyboard route to 20:00.
 */
function onGridKeyDown(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  const el = e.currentTarget
  e.preventDefault()
  const step = Math.max(48, Math.round(el.clientWidth * 0.6))
  el.scrollLeft += e.key === 'ArrowRight' ? step : -step
}

export function OpsHeatmap() {
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoTenant()}|${getDemoActor()}`
  const { data, loading, error } = useViz(getVizHeatmap, refreshKey)
  const model = useMemo(() => (data ? buildModel(data) : null), [data])

  return (
    <VizFrame
      title="Operations heatmap"
      tag={data ? `as of ${data.now}` : 'live with the clock'}
      description="Simulated building temperature through the campus day. Cell intensity is the reading between the coldest and the warmest hour; the outlined cell with the ! mark is the cooling fault."
      ariaLabel={model?.ariaLabel ?? 'Operations heatmap'}
      table={model?.table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
      className="ops-heatmap"
      interactive
    >
      {model && data && (
        <div className="oh-body">
          <div
            className="oh-scroll"
            tabIndex={0}
            role="group"
            onKeyDown={onGridKeyDown}
            aria-label={
              `Heatmap grid, ${model.rows.length} buildings by ${model.hours.length} hours. ` +
              `Scroll horizontally or use the arrow keys to reach every hour.`
            }
          >
            <div
              className="oh-grid"
              style={{ '--oh-count': model.hours.length } as CSSProperties}
              aria-hidden="true"
            >
              <div className="oh-corner">hour →</div>
              {model.hours.map(hour => (
                <div
                  key={hour}
                  className={`oh-hour${hour === model.nowHour ? ' oh-hour--now' : ''}`}
                  title={hour === model.nowHour ? `${hour} — current hour` : hour}
                >
                  {hour}
                </div>
              ))}

              {model.rows.map(row => (
                <Fragment key={row.id}>
                  <div className="oh-row-label" title={row.name}>
                    <span>{row.name}</span>
                  </div>
                  {row.cells.map((cell, i) => {
                    const hour = model.hours[i]
                    const anomaly = Boolean(cell?.anomaly)
                    const classes = [
                      'oh-cell',
                      !cell ? 'oh-cell--empty' : '',
                      hour === model.nowHour ? 'oh-cell--now' : '',
                      anomaly ? 'oh-cell--anomaly' : '',
                    ].filter(Boolean).join(' ')
                    const reading = cell
                      ? `${row.name} · ${cell.hour_label} · ${cell.value.toFixed(1)} ${data.unit}` +
                        (anomaly ? ` · ${data.anomaly_label ?? 'anomaly'}` : '')
                      : `${row.name} · ${hour} · no reading`
                    return (
                      <div
                        key={hour}
                        className={classes}
                        style={{ '--oh-v': level(cell, model) } as CSSProperties}
                        title={reading}
                      >
                        <span className="oh-cell-value">
                          {cell ? cell.value.toFixed(1) : DASH}
                        </span>
                        {anomaly && <span className="oh-cell-flag">!</span>}
                      </div>
                    )
                  })}
                </Fragment>
              ))}
            </div>
          </div>

          <div className="oh-legend">
            <span className="oh-scale">
              <span className="oh-scale-label">{data.min.toFixed(1)} {data.unit}</span>
              <span className="oh-ramp" aria-hidden="true" />
              <span className="oh-scale-label">{data.max.toFixed(1)} {data.unit}</span>
              <span className="oh-scale-caption">synthetic {metricLabel(data.metric)}</span>
            </span>

            {data.anomaly_label ? (
              <span className="oh-anomaly-key">
                <span className="oh-anomaly-swatch" aria-hidden="true">!</span>
                {data.anomaly_label}
                <span className="oh-muted">outlined cells</span>
              </span>
            ) : (
              <span className="oh-muted">No anomaly flagged in this window</span>
            )}

            <span className="oh-now-key">now {data.now}</span>
          </div>

          <p className="oh-note">{data.note}</p>
        </div>
      )}
    </VizFrame>
  )
}

export default OpsHeatmap
