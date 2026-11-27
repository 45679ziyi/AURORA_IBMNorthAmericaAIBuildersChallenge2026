/**
 * Switch the demo tenant and, when the Connected Campus Day is running, carry
 * the same story time into the new tenant before reloading.
 *
 * Used by the header tenant switcher and the portability wall so both follow
 * the same rules. The reload is deliberate: identity, tenant config, badges and
 * every polling hook re-initialise against the new pack.
 */
import {
  getSimState, startScenario, advanceSim, setDemoTenant, setDemoActor,
} from '../api/client'
import { persistDemoTenant, persistDemoActor } from './demoSession'
import { getTz } from './time'

export async function switchDemoTenant(id: string, actor = 'student_alex'): Promise<void> {
  let replayAt: string | null = null

  try {
    const state = await getSimState()
    if (state.mode === 'scenario' && state.virtual_now) {
      // Format with the *current* tenant's zone, then replay at that local time
      // in the new tenant. Each pack tells the same day on its own clock.
      replayAt = new Date(state.virtual_now).toLocaleTimeString('en-GB', {
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: getTz(),
      })
    }
  } catch { /* no replay if the state is unavailable */ }

  setDemoTenant(id)
  setDemoActor(actor)
  persistDemoTenant(id)
  persistDemoActor(actor)

  if (replayAt) {
    try {
      await startScenario('connected_campus_day')
      await advanceSim({ to: replayAt })
    } catch { /* the new tenant may not have a pack day; land in real mode */ }
  }

  window.location.reload()
}
