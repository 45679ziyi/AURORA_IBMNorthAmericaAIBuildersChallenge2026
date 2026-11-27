/**
 * demoSession — per-tab demo state stored in sessionStorage.
 *
 * The demo tenant / persona live in the API client's module state, which is
 * lost on reload.  Persisting them here keeps a judge or presenter on the
 * context they picked for the lifetime of the browser tab (sessionStorage,
 * not localStorage — a fresh tab starts clean).
 *
 * Keys:
 *   aurora-demo-tenant  — tenant id sent as X-Demo-Tenant
 *   aurora-demo-actor   — persona id sent as X-Demo-Actor
 *   aurora-opening-seen — "Day begins" opening overlay has played this session
 *
 * Every access is guarded: sessionStorage throws in some privacy modes.
 */

export const DEMO_TENANT_KEY = 'aurora-demo-tenant'
export const DEMO_ACTOR_KEY = 'aurora-demo-actor'
export const OPENING_SEEN_KEY = 'aurora-opening-seen'

export function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeSession(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value)
  } catch {
    /* storage unavailable — demo still works, just without persistence */
  }
}

export function removeSession(key: string): void {
  try {
    window.sessionStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

export function readDemoTenant(): string | null {
  return readSession(DEMO_TENANT_KEY)
}

export function readDemoActor(): string | null {
  return readSession(DEMO_ACTOR_KEY)
}

export function persistDemoTenant(id: string): void {
  writeSession(DEMO_TENANT_KEY, id)
}

export function persistDemoActor(id: string): void {
  writeSession(DEMO_ACTOR_KEY, id)
}

export function clearDemoIdentity(): void {
  removeSession(DEMO_TENANT_KEY)
  removeSession(DEMO_ACTOR_KEY)
}

export function hasSeenOpening(): boolean {
  return readSession(OPENING_SEEN_KEY) === '1'
}

export function markOpeningSeen(): void {
  writeSession(OPENING_SEEN_KEY, '1')
}
