/** Authenticated ticket-session loader (`GET /api/session`) and local dev-server health probe. */
import { defineHelper } from '@migaia/part-host'

/** Browser-side health probe against a local dev server's `/__part/health` endpoint. */
export async function probeLocalDevHealth(devOrigin: string): Promise<boolean> {
  if (typeof fetch !== 'function' || !devOrigin) return false
  try {
    const res = await fetch(`${devOrigin.replace(/\/+$/, '')}/__part/health`, {
      signal: AbortSignal.timeout(1500)
    })
    return res.ok
  } catch {
    return false
  }
}

/** Loads authenticated ticket-path session info from `GET /api/session` and probes local health. */
export async function loadTicketSession() {
  if (typeof fetch !== 'function') return null
  const res = await fetch('/api/session', { credentials: 'same-origin' }).catch(() => undefined)
  if (!res?.ok) return null
  const body = (await res.json().catch(() => undefined)) as
    | {
        readonly user?: {
          readonly name?: string
          readonly displayName?: string
          readonly email?: string
        }
        readonly editor?: { readonly tenant?: string; readonly project?: string }
        readonly previewUrl?: string | null
        readonly mode?: 'local' | 'cloud'
        readonly localDevOrigin?: string | null
      }
    | undefined
  if (!body?.editor?.project) return null
  const org = body.editor.tenant ?? 'org'
  const project = body.editor.project
  const mode = body.mode === 'local' ? 'local' : 'cloud'
  const localDevOrigin = typeof body.localDevOrigin === 'string' ? body.localDevOrigin : null
  const localReachable =
    mode === 'local' && localDevOrigin ? await probeLocalDevHealth(localDevOrigin) : undefined
  return {
    projectId: `${org}/${project}`,
    previewUrl: typeof body.previewUrl === 'string' ? body.previewUrl : '',
    org,
    project,
    mode,
    localDevOrigin,
    localReachable,
    userName: body.user?.name || body.user?.displayName || '',
    userEmail: body.user?.email || ''
  }
}

export default defineHelper({})
