/**
 * Enables or disables a project integration via `POST /__part/integrations` (proxied to catalog
 * `POST /t/:t/w/:w/p/:p/integrations`), refreshing derived `package.json` or surfacing `422
 * UNIT_REFERENCED` referrers on refusal.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { partApiUrl } from '../helpers/api-origin.ts'
import type { IProjectIntegrationItem } from '../types-ext.ts'

/** Event payload passed from `shadcn:tianshu-integration-card` toggle action. */
type IToggleIntegrationDetail = {
  readonly id?: string
  readonly enabled?: boolean
}

export default defineEffect({
  run: 'toggleProjectIntegration',
  writes: ['project'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Executes an integration enable/disable mutation and updates `project` store state. */
export async function toggleProjectIntegration(
  ctx: IProjectEffectContext<'integrations-action'>
): Promise<void> {
  const detail = ctx.detail as IToggleIntegrationDetail | undefined
  const integrationId = detail?.id
  if (typeof integrationId !== 'string' || integrationId.length === 0) return
  if (typeof fetch !== 'function') return

  const action = detail?.enabled === true ? 'disable' : 'enable'
  const res = await fetch(partApiUrl('/__part/integrations'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, integration: integrationId })
  }).catch(() => undefined)

  if (res === undefined) {
    ctx.stores.project.update((s) => ({
      ...s,
      integrationsError: 'Failed to reach integration service'
    }))
    return
  }

  const body = (await res.json().catch(() => ({}))) as {
    readonly error?: string | { readonly message?: string; readonly code?: string }
    readonly referrers?: readonly string[]
  }

  if (!res.ok) {
    const baseMsg =
      typeof body.error === 'string'
        ? body.error
        : (body.error?.message ?? `Integration ${action} rejected (${res.status})`)
    const refText =
      Array.isArray(body.referrers) && body.referrers.length > 0
        ? ` — referenced by: ${body.referrers.join(', ')}`
        : ''
    ctx.stores.project.update((s) => ({
      ...s,
      integrationsError: `${baseMsg}${refText}`
    }))
    return
  }

  /** Reload updated integration list + derived `package.json`. */
  const listRes = await fetch(partApiUrl('/__part/integrations')).catch(() => undefined)
  if (listRes?.ok) {
    const next = (await listRes.json().catch(() => ({}))) as {
      readonly items?: readonly IProjectIntegrationItem[]
      readonly derivedPackageJson?: Record<string, unknown> | null
    }
    ctx.stores.project.update((s) => ({
      ...s,
      integrations: next.items ?? s.integrations,
      derivedPackageJson: next.derivedPackageJson ?? s.derivedPackageJson,
      integrationsError: ''
    }))
  } else {
    ctx.stores.project.update((s) => ({ ...s, integrationsError: '' }))
  }
}
