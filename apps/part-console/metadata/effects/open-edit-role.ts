/** Opens the edit-member-role dialog pre-populated for a member. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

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
  writeField(ctx.stores.ui, 'selectedMemberId', v)
  writeField(ctx.stores.ui, 'selectedMemberName', ctx.detail?.name ?? v)
  writeField(ctx.stores.ui, 'selectedMemberRole', ctx.detail?.role ?? 'member')
  writeField(ctx.stores.ui, 'editRoleOpen', true)
}

export default defineEffect({ run: 'runOpenEditRole', writes: ['ui'] })
