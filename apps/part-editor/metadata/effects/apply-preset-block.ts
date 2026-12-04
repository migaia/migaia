/**
 * Applies the JSON text typed in one preset block card: a text that is not a JSON object is refused
 * and kept with the reason, anything else replaces the block, is previewed under the typed preset
 * name, and drops the typed text.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withoutKey } from '../helpers/preset-drafts.ts'
import { safeParseJson } from '../helpers/structure-ops.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IPresetsState } from '../stores/presets.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPresetBlock, IPresetSpec } from '../types-ext.ts'
import { finishPresetEdit, startPresetEdit, type IPresetWriteResult } from './save-preset.ts'

export default defineEffect({
  run: 'applyPresetBlock',
  reads: ['ui'],
  writes: ['presets'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Parses `text` as a preset block, or returns why it is refused in `locale`. */
function parseBlock(
  text: string,
  locale: string
): { readonly block: IPresetBlock } | { readonly error: string } {
  /** JSON parse outcome. */
  const parsed = safeParseJson(text)
  if (!parsed.ok) return { error: parsed.error }
  /** Parsed value, which must be a plain object. */
  const value = parsed.value
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return { error: studioMessages[normalizeUiLocale(locale)].presetBlockMustBeObject }
  return { block: value as IPresetBlock }
}

/** Applies the typed text of block `detail.key`; a block with no typed text keeps its saved value. */
export async function applyPresetBlock(
  ctx: IProjectEffectContext<'apply-preset-block'>
): Promise<void> {
  /** Block to apply. */
  const key = (ctx.detail as { readonly key?: string } | undefined)?.key
  if (!key) return
  /** Presets with the typed texts. */
  const presets = ctx.stores.presets.get() as IPresetsState
  /** Text of the block: typed, else saved. */
  const text =
    presets.blockDrafts[key] ??
    JSON.stringify(
      presets.draft.blocks?.[key as keyof IPresetSpec['blocks']] ?? { version: '1.0.0' }
    )
  /** Parsed block or refusal. */
  const result = parseBlock(text, (ctx.stores.ui.get() as IUiState).locale)
  if ('error' in result) {
    ctx.stores.presets.update((p) => ({
      ...p,
      blockErrors: { ...(p as IPresetsState).blockErrors, [key]: result.error }
    }))
    return
  }
  /** Preset with the block replaced, under the name the form shows. */
  const spec: IPresetSpec = {
    ...presets.draft,
    name: presets.nameDraft.edited ? presets.nameDraft.text : presets.draft.name,
    blocks: { ...presets.draft.blocks, [key]: result.block }
  }
  ctx.stores.presets.update((p) => ({
    ...p,
    blockDrafts: withoutKey((p as IPresetsState).blockDrafts, key),
    blockErrors: withoutKey((p as IPresetsState).blockErrors, key)
  }))
  /** Client-rendered files shown while the server renders. */
  const clientFiles = startPresetEdit(ctx, spec, false)
  /** Server answer. */
  const res = await ctx.resources['dev-server'].savePreset({
    id: spec.id,
    spec,
    previewOnly: true
  })
  finishPresetEdit(ctx, spec, false, clientFiles, res as IPresetWriteResult)
}
