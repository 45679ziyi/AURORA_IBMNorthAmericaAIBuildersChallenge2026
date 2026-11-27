/**
 * PortabilityWall — visual 7 from the showpiece reference.
 *
 * Four universities side by side at the same instant: local clock and format,
 * time zone, term system, credit unit and a mini campus shape drawn from each
 * pack's building coordinates. Selecting a card switches the demo tenant.
 */
import { useMemo } from 'react'
import { useIdentity } from '../hooks/useIdentity'
import { useNow } from '../hooks/useNow'
import { getDemoActor, getDemoTenant } from '../api/client'
import { switchDemoTenant } from '../lib/switchTenant'
import { VizFrame, SimulationTag, type VizTable } from './VizFrame'
import { useViz, getVizPortability } from './vizApi'
import { scaleLinear } from './geometry'
import type { Building } from './types'
import './PortabilityWall.css'

function miniPath(buildings: Building[], w: number, h: number) {
  if (buildings.length === 0) return []
  const xs = buildings.map(b => b.x)
  const ys = buildings.map(b => b.y)
  const sx = scaleLinear([Math.min(...xs), Math.max(...xs) || 1], [12, w - 12])
  const sy = scaleLinear([Math.min(...ys), Math.max(...ys) || 1], [10, h - 10])
  return buildings.map(b => ({ id: b.id, x: sx(b.x), y: sy(b.y) }))
}

export function PortabilityWall() {
  const { currentTenant } = useIdentity()
  const { simState } = useNow()
  const refreshKey = `${simState?.virtual_now ?? 'static'}|${getDemoTenant()}|${getDemoActor()}`
  const { data, loading, error } = useViz(getVizPortability, refreshKey)

  const table: VizTable | undefined = useMemo(() => data ? {
    caption: 'Four universities at the same instant',
    columns: ['University', 'Local time', 'Clock', 'Time zone', 'Term system', 'Credit unit'],
    rows: data.tenants.map(t => [
      t.short_name, t.local_time, t.clock, t.time_zone, t.term_system, t.credit_unit,
    ]),
  } : undefined, [data])

  function choose(id: string) {
    if (id === currentTenant) return
    // Carries the current story time into the new tenant and reloads.
    void switchDemoTenant(id)
  }

  return (
    <VizFrame
      title="One build, four universities"
      tag="a university is a pack"
      description="The same moment in four time zones, four term systems and four clocks. Pick one to switch the demo tenant — no code branch, one validated pack."
      ariaLabel="Portability wall: four universities side by side with local time, clock format, term system and credit unit"
      table={table}
      loading={loading}
      error={error}
      action={<SimulationTag />}
      interactive
    >
      {data && (
        <div className="pw-grid">
          {data.tenants.map(t => {
            const active = t.id === currentTenant
            const dots = miniPath(t.buildings, 180, 70)
            return (
              <button
                key={t.id}
                type="button"
                className={`pw-card${active ? ' pw-card-active' : ''}`}
                onClick={() => choose(t.id)}
                aria-pressed={active}
                aria-label={`${t.short_name}, local time ${t.local_time}, ${t.clock} clock, ${t.term_system}. ${active ? 'Current tenant.' : 'Switch to this tenant.'}`}
              >
                <span className="pw-card-head">
                  <span className="pw-name">{t.short_name}</span>
                  {active && <span className="pw-current">current</span>}
                </span>

                <span className="pw-time">{t.local_time}</span>
                <span className="pw-tz">{t.time_zone.replace(/_/g, ' ')} · {t.clock} clock</span>

                <svg className="pw-mini" viewBox="0 0 180 70" role="presentation" aria-hidden="true">
                  <rect x="1" y="1" width="178" height="68" rx="10" className="pw-mini-frame" />
                  {dots.map((d, i) => (
                    <circle key={`${d.id}-${i}`} cx={d.x} cy={d.y} r={i === 0 ? 5 : 3.2} className="pw-dot" />
                  ))}
                </svg>

                <span className="pw-meta">
                  <span>{t.term_system}</span>
                  <span>{t.credit_unit}</span>
                  <span>week starts {t.week_start}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </VizFrame>
  )
}
