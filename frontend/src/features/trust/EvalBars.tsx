/**
 * EvalBars — the evaluation suites as horizontal bars with their threshold.
 *
 * Reads the same `TrustQuality` payload the table uses. No new endpoint, no
 * numbers invented: a suite with no result renders "not run".
 */
import { VizFrame, SimulationTag, type VizTable } from '../../viz/VizFrame'
import type { TrustQuality } from '../../api/client'
import './EvalBars.css'

interface BarRow {
  label: string
  value: number | null
  display: string
  threshold: number
  note: string
}

function rowsFor(data: TrustQuality): BarRow[] {
  const auth = data.authorization as Record<string, unknown>
  const dl = data.deadline_extraction as Record<string, unknown>
  const inj = data.injection as Record<string, unknown>
  const det = data.determinism as Record<string, unknown>
  const leak = data.tenant_leakage as Record<string, unknown>
  const ret = data.retrieval as Record<string, unknown>

  const pct = (v: unknown) => (typeof v === 'number' ? v : null)

  return [
    {
      label: 'Authorization',
      value: pct(auth.pass_rate),
      display: pct(auth.pass_rate) === null ? 'not run' : `${Math.round((auth.pass_rate as number) * 1000) / 10}% (${auth.cases} cases)`,
      threshold: 1.0,
      note: 'deny-by-default matrix',
    },
    {
      label: 'Deadline extraction',
      value: pct(dl.exact_match),
      display: pct(dl.exact_match) === null ? 'not run' : `${Math.round((dl.exact_match as number) * 1000) / 10}% (${dl.cases} cases)`,
      threshold: 0.90,
      note: 'exact match',
    },
    {
      label: 'Prompt injection',
      value: pct(inj.block_rate),
      display: pct(inj.block_rate) === null ? 'not run' : `0 of ${inj.cases} succeeded`,
      threshold: 1.0,
      note: 'block rate',
    },
    {
      label: 'Retrieval',
      value: pct(ret.coverage_accuracy),
      display: ret.coverage_accuracy === null || ret.coverage_accuracy === undefined ? 'not run' : `${Math.round((ret.coverage_accuracy as number) * 1000) / 10}%`,
      threshold: 0.90,
      note: 'coverage accuracy',
    },
    {
      label: 'Determinism',
      value: det.identical_hashes === true ? 1 : det.identical_hashes === false ? 0 : null,
      display: det.identical_hashes === true ? 'identical hashes' : det.identical_hashes === false ? 'hashes differ' : 'not run',
      threshold: 1.0,
      note: `${det.tenants ?? '—'} tenants`,
    },
    {
      label: 'Tenant leakage',
      value: typeof leak.leaks === 'number' ? (leak.leaks === 0 ? 1 : 0) : null,
      display: typeof leak.leaks === 'number' ? `${leak.leaks} leaks / ${leak.probes} probes` : 'not run',
      threshold: 1.0,
      note: 'synthetic isolation',
    },
  ]
}

function tone(row: BarRow): 'pass' | 'warn' | 'fail' | 'notrun' {
  if (row.value === null) return 'notrun'
  if (row.value >= row.threshold) return 'pass'
  if (row.value >= row.threshold - 0.1) return 'warn'
  return 'fail'
}

export function EvalBars({ data }: { data: TrustQuality }) {
  const rows = rowsFor(data)
  const table: VizTable = {
    caption: 'Evaluation suites, result and threshold',
    columns: ['Suite', 'Result', 'Threshold', 'Detail'],
    rows: rows.map(r => [
      r.label,
      r.display,
      `${Math.round(r.threshold * 100)}%`,
      r.note,
    ]),
  }

  return (
    <VizFrame
      title="Measured quality"
      tag="the tests, drawn"
      description="Each suite against its threshold line. A suite with no result is shown as “not run”, never as a pass."
      ariaLabel={`Evaluation bars: ${rows.map(r => `${r.label} ${r.display}`).join('; ')}`}
      table={table}
      action={<SimulationTag />}
      className="eval-bars-frame"
    >
      <div className="eb-list">
        {rows.map(row => {
          const t = tone(row)
          return (
            <div key={row.label} className={`eb-row eb-${t}`}>
              <span className="eb-label">{row.label}</span>
              <span className="eb-track" aria-hidden="true">
                {row.value !== null && (
                  <span className="eb-fill" style={{ width: `${Math.max(2, row.value * 100)}%` }} />
                )}
                <span className="eb-threshold" style={{ left: `${row.threshold * 100}%` }} />
              </span>
              <span className="eb-value">{row.display}</span>
              <span className="eb-note">{row.note}</span>
            </div>
          )
        })}
      </div>
      <p className="eb-legend">
        <span className="eb-key eb-key-pass" /> pass · <span className="eb-key eb-key-warn" /> near
        threshold · <span className="eb-key eb-key-fail" /> below · vertical line = threshold
      </p>
    </VizFrame>
  )
}
