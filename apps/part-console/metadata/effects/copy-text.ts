/** Copies `detail.value` to the clipboard and shows the link-copied toast. */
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

/** Copies arbitrary text (e.g. `partom link` command) to clipboard. */
export async function runCopyText(ctx: ICtx): Promise<void> {
  const text = ctx.detail?.value
  if (!text) return
  try {
    await globalThis.navigator?.clipboard?.writeText(text)
  } catch {
    /* ignore headless clipboard error */
  }
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  ctx.stores.session.setField('statusMessage', tConsole(locale, 'project.linkCopied'))
}

export default defineEffect({ run: 'runCopyText', reads: ['session'], writes: ['session'] })
