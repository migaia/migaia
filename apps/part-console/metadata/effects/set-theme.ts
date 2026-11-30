/** Persists and applies the selected console theme mode. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { saveThemePreference, type ConsoleThemeMode } from '../helpers/preferences.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Updates session theme mode and persists user preference. */
export async function runSetTheme(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const v = ctx.detail?.value
  const mode: ConsoleThemeMode = v === 'light' || v === 'system' ? v : 'dark'
  saveThemePreference(mode, String(s.userId ?? ''))
  writeField(ctx.stores.session, 'theme', mode)
}

export default defineEffect({ run: 'runSetTheme', reads: ['session'], writes: ['session'] })
