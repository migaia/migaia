/** Records a version restore confirmation toast in session state. */
import { defineEffect } from '@migaia/part-host'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Surfaces localized version-restored feedback. */
export async function runRestoreVersion(ctx: ICtx): Promise<void> {
  const locale = String(ctx.stores.session.get().locale ?? 'zh')
  succeedAction(ctx.stores.session, tConsole(locale, 'history.restored'))
}

export default defineEffect({
  run: 'runRestoreVersion',
  reads: ['session'],
  writes: ['session'],
  input: 'console-action-input',
  result: 'action-result'
})
