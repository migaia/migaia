/** Opens the Link Local Folder dialog and mints a live one-time `partom link --code` command. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Opens the link dialog and requests a one-time link code from `link.mintCode`. */
export async function runOpenLinkFolder(ctx: ICtx): Promise<void> {
  writeField(ctx.stores.ui, 'menuOpen', false)
  writeField(ctx.stores.ui, 'tenantMenuOpen', false)
  writeField(ctx.stores.ui, 'linkCommandText', '')
  writeField(ctx.stores.ui, 'linkLocalOpen', true)
  const s = ctx.stores.session.get()
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  const ws = String(s.activeWorkspace ?? '')
  const proj = String(s.activeProject ?? '')
  if (activeTenant === '' || ws === '' || proj === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/link.mintCode`,
    payload: {}
  })) as { readonly ok?: boolean; readonly command?: string } | undefined
  if (res?.ok !== false && typeof res?.command === 'string' && res.command.trim() !== '') {
    writeField(ctx.stores.ui, 'linkCommandText', res.command.trim())
  }
}

export default defineEffect({
  run: 'runOpenLinkFolder',
  reads: ['session'],
  writes: ['ui'],
  resources: ['catalog']
})
