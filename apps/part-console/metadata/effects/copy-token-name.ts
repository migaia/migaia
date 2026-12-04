/** Copies a theme token name to the clipboard without a status toast. */
import { defineEffect } from '@migaia/part-host'

/** Effect context: only the copied value is read; the effect touches no store. */
type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores?: Readonly<Record<string, unknown>>
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Writes `detail.value` to the clipboard. A missing clipboard or a refused write leaves the page
 * unchanged, as the token name stays visible and selectable in the table.
 */
export async function runCopyTokenName(ctx: ICtx): Promise<void> {
  /** Token name to copy. */
  const text = ctx.detail?.value
  if (!text) return
  try {
    await globalThis.navigator?.clipboard?.writeText(text)
  } catch {
    /* clipboard refused (no permission or headless); the name stays visible */
  }
}

export default defineEffect({ run: 'runCopyTokenName' })
