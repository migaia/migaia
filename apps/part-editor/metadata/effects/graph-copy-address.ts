/** Copies the inspected graph node address to the system clipboard. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

export default defineEffect({
  run: 'graphCopyAddress',
  writes: [],
  input: 'studio-action',
  result: 'studio-void'
})

/** Writes `detail.address` to `navigator.clipboard` when available. */
export async function graphCopyAddress(
  ctx: IProjectEffectContext<'graph-copy-address'>
): Promise<void> {
  const raw = ctx.detail as { readonly address?: unknown } | undefined
  const text = typeof raw?.address === 'string' ? raw.address : ''
  if (text && typeof navigator !== 'undefined' && navigator.clipboard) {
    void navigator.clipboard.writeText(text).catch(() => undefined)
  }
}
