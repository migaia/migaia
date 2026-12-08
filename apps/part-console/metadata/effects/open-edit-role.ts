/** Opens the edit-member-role dialog pre-populated for a member. */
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
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Opens the edit-member-role dialog pre-populated for a member. */
export async function runOpenEditRole(ctx: ICtx): Promise<void> {
  const v = ctx.detail?.value
  if (!v) return
  ctx.stores.ui.setField('selectedMemberId', v)
  ctx.stores.ui.setField('selectedMemberName', ctx.detail?.name ?? v)
  ctx.stores.ui.setField('selectedMemberRole', ctx.detail?.role ?? 'member')
  ctx.stores.ui.setField('dialogError', '')
  ctx.stores.ui.setField('editRoleOpen', true)
}

export default defineEffect({ run: 'runOpenEditRole', writes: ['ui'] })
