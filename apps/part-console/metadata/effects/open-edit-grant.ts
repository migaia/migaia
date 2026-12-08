/** Opens the edit-workspace-grant dialog pre-populated for a member. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly dialog?: string
    readonly depth?: number
  }
  readonly stores: {
    readonly session: IMutableStore
    readonly catalog: IMutableStore
    readonly ui: IMutableStore
  }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Opens the edit-workspace-grant dialog pre-populated for a member. */
export async function runOpenEditGrant(ctx: ICtx): Promise<void> {
  const v = ctx.detail?.value
  if (!v) return
  const rawWs = ctx.stores.catalog.get().workspaces
  const firstWs =
    Array.isArray(rawWs) &&
    typeof (rawWs[0] as { readonly id?: string } | undefined)?.id === 'string'
      ? (rawWs[0] as { readonly id: string }).id
      : ''
  ctx.stores.ui.setField('selectedMemberId', v)
  ctx.stores.ui.setField('selectedMemberName', ctx.detail?.name ?? v)
  ctx.stores.ui.setField(
    'grantWorkspaceId',
    String(ctx.stores.session.get().activeWorkspace || firstWs)
  )
  ctx.stores.ui.setField('grantAccess', 'write')
  ctx.stores.ui.setField('dialogError', '')
  ctx.stores.ui.setField('editGrantOpen', true)
}

export default defineEffect({
  run: 'runOpenEditGrant',
  reads: ['session', 'catalog'],
  writes: ['ui']
})
