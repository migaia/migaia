/**
 * Keeps the JSON text typed in one preset block card until its apply button is pressed, and drops
 * the refusal shown for that block, since the text it judged is gone.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withoutKey } from '../helpers/preset-drafts.ts'
import type { IPresetsState } from '../stores/presets.ts'

export default defineEffect({
  run: 'presetBlockDraft',
  writes: ['presets'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Stores `detail.text` as the typed text of block `detail.key`. */
export async function presetBlockDraft(
  ctx: IProjectEffectContext<'preset-block-draft'>
): Promise<void> {
  /** Block and its typed text. */
  const detail = ctx.detail as { readonly key?: string; readonly text?: string } | undefined
  if (!detail?.key) return
  /** Block whose text changed. */
  const key = detail.key
  ctx.stores.presets.update((p) => ({
    ...p,
    blockDrafts: { ...(p as IPresetsState).blockDrafts, [key]: String(detail.text ?? '') },
    blockErrors: withoutKey((p as IPresetsState).blockErrors, key)
  }))
}
