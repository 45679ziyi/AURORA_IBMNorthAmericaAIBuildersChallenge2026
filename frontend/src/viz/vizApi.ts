/** Typed fetch helpers for the /viz/* projection endpoints. */
import { useEffect, useRef, useState } from 'react'
import { getDemoActor, getDemoTenant } from '../api/client'
import type {
  FlowData, MapData, SpineData, ImpactData, ReachData, PortabilityData, DayData,
  HeatmapData, WhyData, VerifyData,
} from './types'

const BASE = '/api/v1'

async function vizFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Demo-Tenant': getDemoTenant(),
      'X-Demo-Actor': getDemoActor(),
    },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }))
    const d = body?.detail
    const message = typeof d === 'string'
      ? d
      : d && typeof d === 'object' && typeof d.message === 'string'
        ? d.message
        : `HTTP ${res.status}`
    throw new Error(message)
  }
  return res.json() as Promise<T>
}

export const getVizFlow = () => vizFetch<FlowData>('/viz/flow')
export const getVizMap = () => vizFetch<MapData>('/viz/map')
export const getVizSpine = (eventId: string) =>
  vizFetch<SpineData>(`/viz/spine/${encodeURIComponent(eventId)}`)
export const getVizImpact = (eventId: string) =>
  vizFetch<ImpactData>(`/viz/impact/${encodeURIComponent(eventId)}`)
export const getVizReach = (eventId: string) =>
  vizFetch<ReachData>(`/viz/reach/${encodeURIComponent(eventId)}`)
export const getVizPortability = () => vizFetch<PortabilityData>('/viz/portability')
export const getVizDay = () => vizFetch<DayData>('/viz/day')
export const getVizHeatmap = () => vizFetch<HeatmapData>('/viz/heatmap')
export const getVizWhy = (eventId: string) =>
  vizFetch<WhyData>(`/viz/why/${encodeURIComponent(eventId)}`)
export const getVizVerify = (eventId: string) =>
  vizFetch<VerifyData>(`/viz/verify/${encodeURIComponent(eventId)}`)

export interface VizState<T> {
  data: T | null
  loading: boolean
  error: string | null
}

/**
 * Fetch a projection and refetch whenever `refreshKey` changes (the virtual
 * clock or the current persona/tenant).  `loader` must be stable or inline —
 * it is re-created on each render, so the effect keys off `refreshKey` only.
 */
export function useViz<T>(
  loader: () => Promise<T>,
  refreshKey: string | number = 0,
): VizState<T> {
  const [state, setState] = useState<VizState<T>>({ data: null, loading: true, error: null })
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    let cancelled = false
    // Stale-while-revalidate: keep the last good projection on screen while
    // the next minute is fetched. Showing the loading skeleton on every clock
    // tick made the map blink once per simulated minute.
    setState(prev => ({ ...prev, loading: prev.data === null, error: null }))
    loaderRef.current()
      .then(data => { if (!cancelled) setState({ data, loading: false, error: null }) })
      .catch(err => {
        if (!cancelled) {
          setState(prev => prev.data
            ? { ...prev, loading: false, error: null }
            : { data: null, loading: false, error: String(err?.message ?? err) })
        }
      })
    return () => { cancelled = true }
  }, [refreshKey])

  return state
}
