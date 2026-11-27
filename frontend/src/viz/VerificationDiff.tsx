/**
 * VerificationDiff — the model's sentence beside the facts that back it.
 *
 * GET /viz/verify/{eventId} returns the generated text, the verified fact set
 * and the values the verifier rejected. The left column is the exact model
 * text with every standalone number tinted by its verification state; the
 * right column is the fact set (`label · value · source`) with a badge per
 * row and the rejection reason for anything that failed. Nothing is invented:
 * a value is highlighted only when it appears in `facts[].value` or
 * `rejected[].value`.
 */
import { useMemo } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import { useNow } from '../hooks/useNow'
import { SimulationTag, VizFrame, type VizTable } from './VizFrame'
import { getVizVerify, useViz } from './vizApi'
import type { VerifyData } from './types'
import './VerificationDiff.css'

interface Hit {
  status: 'verified' | 'rejected'
  label: string
  value: string
  reason?: string
}

/** Standalone numbers only: "LH2" or "LH1" are identifiers, not quantities. */
function numbersIn(text: string): string[] {
  return text.match(/\b\d+(?:\.\d+)?\b/g) ?? []
}

/** Numeric token → how it was checked. Rejected values win on a collision. */
function buildHits(data: VerifyData): Map<string, Hit> {
  const hits = new Map<string, Hit>()
  for (const fact of data.facts) {
    if (fact.status !== 'verified') continue
    for (const token of numbersIn(fact.value)) {
      if (!hits.has(token)) {
        hits.set(token, { status: 'verified', label: fact.label, value: fact.value })
      }
    }
  }
  for (const row of data.rejected) {
    for (const token of numbersIn(row.value)) {
      hits.set(token, {
        status: 'rejected',
        label: row.label,
        value: row.value,
        reason: row.reason,
      })
    }
  }
  return hits
}

function ModelText({ text, hits }: { text: string; hits: Map<string, Hit> }) {
  const parts = text.split(/(\b\d+(?:\.\d+)?\b)/g)
  return (
    <p className="vd-model">
      {parts.map((part, index) => {
        if (index % 2 === 0) return part
        const hit = hits.get(part)
        if (!hit) return part
        const title = hit.status === 'verified'
          ? `Verified ${hit.label}: ${hit.value}`
          : `Rejected ${hit.label}: ${hit.value} — ${hit.reason ?? 'not verified'}`
        return (
          <span
            key={index}
            className={`vd-num vd-num-${hit.status}`}
            title={title}
          >
            {part}
          </span>
        )
      })}
    </p>
  )
}

function verifyAriaLabel(data: VerifyData | null): string {
  if (!data) return 'AI verification'
  const facts = data.facts
    .map(fact => `${fact.label} ${fact.value}, from ${fact.source}`)
    .join('; ')
  const rejected = data.rejected
    .map(row => `${row.label} ${row.value} rejected, ${row.reason}`)
    .join('; ')
  return [
    'AI verification.',
    `The model wrote: ${data.model_text}`,
    facts ? `Verified facts: ${facts}.` : null,
    rejected ? `Rejected: ${rejected}.` : null,
    data.fallback,
  ].filter(Boolean).join(' ')
}

function verifyTable(data: VerifyData): VizTable {
  const rows: (string | number)[][] = [
    ...data.facts.map(fact => [fact.label, fact.value, fact.status, fact.source]),
    ...data.rejected.map(row => [row.label, row.value, 'rejected', row.reason]),
  ]
  return {
    caption: "The model's sentence with every number checked against the fact set.",
    columns: ['Fact', 'Value', 'Status', 'Source'],
    rows,
  }
}

export interface VerificationDiffProps {
  eventId?: string
  className?: string
}

export function VerificationDiff({ eventId = 'incident', className }: VerificationDiffProps) {
  const { simState } = useNow()
  // Refetch on the virtual clock and whenever the persona or tenant changes:
  // /viz/verify is role-gated, so the actor genuinely changes the answer.
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoActor()}|${getDemoTenant()}`
  const { data, loading, error } = useViz(() => getVizVerify(eventId), refreshKey)

  const hits = useMemo(() => (data ? buildHits(data) : new Map<string, Hit>()), [data])
  const ariaLabel = useMemo(() => verifyAriaLabel(data), [data])
  const table = useMemo(() => (data ? verifyTable(data) : undefined), [data])

  return (
    <VizFrame
      className={`verification-diff${className ? ` ${className}` : ''}`}
      title="AI verification"
      tag="every number checked"
      description="The generated sentence on the left; the facts the verifier accepted or rejected on the right."
      ariaLabel={ariaLabel}
      table={table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
    >
      {data && (
        <>
          <div className="vd-grid">
            <div className="vd-col vd-col-model">
              <h3 className="vd-col-title">Model text</h3>
              <ModelText text={data.model_text} hits={hits} />
              <p className="vd-key">
                <span className="vd-num vd-num-verified">checked number</span>
                <span className="vd-key-sep" aria-hidden="true">·</span>
                <span className="vd-num vd-num-rejected">rejected value</span>
              </p>
            </div>

            <div className="vd-col vd-col-facts">
              <h3 className="vd-col-title">
                Fact set
                <span className="vd-count">
                  {data.facts.length} verified · {data.rejected.length} rejected
                </span>
              </h3>
              <ul className="vd-facts">
                {data.facts.map((fact, index) => (
                  <li key={`fact-${index}`} className={`vd-fact vd-fact-${fact.status}`}>
                    <span className={`vd-badge vd-badge-${fact.status}`}>{fact.status}</span>
                    <span className="vd-fact-body">
                      <span className="vd-fact-line">
                        <span className="vd-fact-label">{fact.label}</span>
                        <span className="vd-sep" aria-hidden="true">·</span>
                        <span className="vd-fact-value">{fact.value}</span>
                        <span className="vd-sep" aria-hidden="true">·</span>
                        <span className="vd-fact-source">{fact.source}</span>
                      </span>
                    </span>
                  </li>
                ))}
                {data.rejected.map((row, index) => (
                  <li key={`rejected-${index}`} className="vd-fact vd-fact-rejected">
                    <span className="vd-badge vd-badge-rejected">rejected</span>
                    <span className="vd-fact-body">
                      <span className="vd-fact-line">
                        <span className="vd-fact-label">{row.label}</span>
                        <span className="vd-sep" aria-hidden="true">·</span>
                        <span className="vd-fact-value">{row.value}</span>
                      </span>
                      <span className="vd-reason">Not verified — {row.reason}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="vd-fallback">{data.fallback}</p>
        </>
      )}
    </VizFrame>
  )
}

export default VerificationDiff
