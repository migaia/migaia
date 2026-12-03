/** Persists and applies the selected console locale (`zh` or `en`). */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import {
  CONSOLE_DEFAULT_LOCALE,
  saveLocalePreference,
  type ConsoleLocale
} from '../helpers/preferences.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Updates session locale and persists user preference. */
export async function runSetLocale(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const next: ConsoleLocale = normalizeUiLocale(ctx.detail?.value, CONSOLE_DEFAULT_LOCALE)
  saveLocalePreference(next, String(s.userId ?? ''))
  ctx.stores.session.setField('locale', next)
}

export default defineEffect({ run: 'runSetLocale', reads: ['session'], writes: ['session'] })
