/** Signs out the current editor session via `POST /api/logout` and clears user identity in UI store. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'signOut',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Ends the authenticated editor session cookie and reloads to the unauthenticated boundary. */
export async function signOut(ctx: IProjectEffectContext<'sign-out'>): Promise<void> {
  if (typeof fetch === 'function') {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(
      () => undefined
    )
  }
  ctx.stores.ui.update((u) => ({ ...u, userName: '', userEmail: '' }))
  if (typeof window !== 'undefined') window.location.assign('/')
}
