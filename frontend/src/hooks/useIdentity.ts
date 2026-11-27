/**
 * useIdentity — U1 hook.
 *
 * Loads the current actor's identity from GET /identity/me and exposes
 * helpers to switch the tenant and persona.  Switching re-fetches identity
 * immediately and notifies the rest of the app via a storage event so that
 * polling hooks (useNow, etc.) can re-initialise.
 *
 * Persistence: the demo tenant and persona are remembered in sessionStorage
 * (`aurora-demo-tenant`, `aurora-demo-actor`) so a reload keeps the presenter
 * on the context they chose.  The restore runs once at module load, before
 * any render, because the API client reads the demo context from module-level
 * state when it builds request headers.
 *
 * If a restored tenant/persona no longer exists server-side, the first load
 * fails; we then fall back to the built-in defaults once and retry, so a
 * stale sessionStorage value can never leave the app without an identity.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  getIdentityMe, getPersonas,
  setDemoTenant, setDemoActor, getDemoTenant, getDemoActor,
  type IdentityMe, type PersonaInfo,
} from '../api/client'
import {
  readDemoTenant, readDemoActor,
  persistDemoTenant, persistDemoActor, clearDemoIdentity,
} from '../lib/demoSession'

const DEFAULT_TENANT = 'sbu_demo'
const DEFAULT_ACTOR = 'student_alex'

/** Restore the tab's demo context once, before the first render. */
const restored = ((): { tenant: string; actor: string; restored: boolean } => {
  const storedTenant = readDemoTenant()
  const storedActor = readDemoActor()
  if (storedTenant) setDemoTenant(storedTenant)
  if (storedActor) setDemoActor(storedActor)
  return {
    tenant: storedTenant ?? getDemoTenant(),
    actor: storedActor ?? getDemoActor(),
    restored: Boolean(storedTenant || storedActor),
  }
})()

async function fetchIdentity(): Promise<{ identity: IdentityMe; personas: PersonaInfo[] }> {
  const [identity, personas] = await Promise.all([getIdentityMe(), getPersonas()])
  return { identity, personas }
}

/** True when the server rejected the restored demo context (not a network blip). */
function isStaleContextError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : ''
  return /unknown persona|tenant .* not found/i.test(message)
}

export interface IdentityState {
  me: IdentityMe | null
  personas: PersonaInfo[]
  currentTenant: string
  currentActor: string
  loading: boolean
  switchTenant: (id: string) => void
  switchActor: (id: string) => void
}

export function useIdentity(): IdentityState {
  const [me, setMe] = useState<IdentityMe | null>(null)
  const [personas, setPersonas] = useState<PersonaInfo[]>([])
  const [currentTenant, setCurrentTenant] = useState(restored.tenant)
  const [currentActor,  setCurrentActor]  = useState(restored.actor)
  const [loading, setLoading] = useState(false)
  // Only the very first load may reset a restored-but-unusable context.
  const canFallBackRef = useRef(restored.restored)

  const applyIdentity = useCallback((identity: IdentityMe, list: PersonaInfo[]) => {
    setMe(identity)
    setPersonas(list)
    // Sync the actor — the server validates it and may normalise it.
    // NOTE: do not copy identity.tenant back into the demo context.  The
    // current /identity/me implementation does not bind X-Demo-Tenant as a
    // header, so its `tenant` field always reports the default tenant; the
    // real tenant selection lives in the client header + sessionStorage.
    if (identity.actor_id) {
      setDemoActor(identity.actor_id)
      setCurrentActor(identity.actor_id)
      persistDemoActor(identity.actor_id)
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { identity, personas: list } = await fetchIdentity()
      applyIdentity(identity, list)
    } catch (err) {
      if (canFallBackRef.current && isStaleContextError(err)) {
        // The restored tenant/persona is stale — reset to the shipped demo
        // context once and retry.  Never loop.
        canFallBackRef.current = false
        clearDemoIdentity()
        setDemoTenant(DEFAULT_TENANT)
        setDemoActor(DEFAULT_ACTOR)
        setCurrentTenant(DEFAULT_TENANT)
        setCurrentActor(DEFAULT_ACTOR)
        persistDemoTenant(DEFAULT_TENANT)
        persistDemoActor(DEFAULT_ACTOR)
        try {
          const { identity, personas: list } = await fetchIdentity()
          applyIdentity(identity, list)
        } catch {
          // Non-fatal: leave stale state if the API is still unavailable.
        }
      }
      // Otherwise non-fatal: leave stale state
    } finally {
      setLoading(false)
    }
  }, [applyIdentity])

  useEffect(() => { load() }, [load])

  const switchTenant = useCallback((id: string) => {
    setDemoTenant(id)
    setCurrentTenant(id)
    persistDemoTenant(id)
    // Reset actor to default for the new tenant
    setDemoActor(DEFAULT_ACTOR)
    setCurrentActor(DEFAULT_ACTOR)
    persistDemoActor(DEFAULT_ACTOR)
    load()
  }, [load])

  const switchActor = useCallback((id: string) => {
    setDemoActor(id)
    setCurrentActor(id)
    persistDemoActor(id)
    load()
  }, [load])

  return { me, personas, currentTenant, currentActor, loading, switchTenant, switchActor }
}
