/**
 * VizFrame — the accessible shell around every showpiece graphic.
 *
 * Each visual is one <figure>: a labelled SVG (role="img") plus a visually
 * hidden data table with the same numbers, so a screen reader gets the facts
 * even when the drawing carries them visually.
 */
import type { ReactNode } from 'react'
import './viz.css'

export interface VizTable {
  caption: string
  columns: string[]
  rows: (string | number)[][]
}

export interface VizFrameProps {
  title: string
  tag?: string
  description?: string
  ariaLabel: string
  table?: VizTable
  loading?: boolean
  error?: string | null
  action?: ReactNode
  className?: string
  /** Set true when the visual contains real interactive controls. */
  interactive?: boolean
  children: ReactNode
}

export function VizFrame({
  title, tag, description, ariaLabel, table, loading, error, action, className,
  interactive = false, children,
}: VizFrameProps) {
  return (
    <section className={`viz-frame${className ? ` ${className}` : ''}`} aria-label={title}>
      {(title || tag) && (
        <header className="viz-frame-head">
          <div className="viz-frame-titles">
            <h2 className="viz-frame-title">{title}</h2>
            {tag && <span className="viz-frame-tag">{tag}</span>}
          </div>
          {action}
        </header>
      )}
      {description && <p className="viz-frame-desc">{description}</p>}

      <div className="viz-frame-body">
        {loading && <div className="viz-frame-state">Loading the simulated day…</div>}
        {!loading && error && (
          <div className="viz-frame-state viz-frame-error" role="alert">
            This view could not be computed for the current role. {error}
          </div>
        )}
        {!loading && !error && (
          <div className="viz-canvas" role={interactive ? 'group' : 'img'} aria-label={ariaLabel}>
            {children}
          </div>
        )}
      </div>

      {table && !loading && !error && (
        <table className="viz-sr-table">
          <caption>{table.caption}</caption>
          <thead>
            <tr>{table.columns.map(c => <th key={c} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => j === 0
                  ? <th key={j} scope="row">{cell}</th>
                  : <td key={j}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** Tiny "simulation" marker used on every visual. */
export function SimulationTag() {
  return <span className="viz-sim-tag demo-only" title="Computed from the synthetic simulated day">SIMULATION</span>
}
