/** Copies a metadata graph node address to the clipboard and shows copied toast. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Copies a node address to clipboard. */
export async function runCopyAddress(ctx: ICtx): Promise<void> {
  const text = ctx.detail?.value
  if (!text) return
  if (typeof globalThis.navigator === 'object' && globalThis.navigator.clipboard !== undefined) {
    void globalThis.navigator.clipboard.writeText(text).catch(() => undefined)
  }
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  ctx.stores.session.setField('statusMessage', tConsole(locale, 'assets.copied'))
}

export default defineEffect({ run: 'runCopyAddress', reads: ['session'], writes: ['session'] })
