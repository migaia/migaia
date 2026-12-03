/** Records a version restore confirmation toast in session state. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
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
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  ctx.stores.session.setField('statusMessage', tConsole(locale, 'history.restored'))
}

export default defineEffect({
  run: 'runRestoreVersion',
  reads: ['session'],
  writes: ['session'],
  input: 'console-action-input',
  result: 'action-result'
})
