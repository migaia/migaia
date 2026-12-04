/**
 * Loads local project presets from `GET /__part/presets` (falling back to bundled defaults) when
 * opening `/studio/presets` or switching presets.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { DEFAULT_ECOMMERCE_PRESET, renderPresetFilesClient } from '../helpers/preset-ops.ts'
import type { IPresetsState } from '../stores/presets.ts'
import type { IPresetRenderedFile, IPresetSpec, IPresetSummary } from '../types-ext.ts'

export default defineEffect({
  run: 'loadPresets',
  writes: ['presets'],
  resources: ['dev-server'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Loads the preset list and populates the active preset draft and live generated file preview. */
export async function loadPresets(ctx: IProjectEffectContext<'load-presets'>): Promise<void> {
  /** Optional explicit preset id requested by the selector. */
  const requestedId =
    typeof (ctx.detail as unknown) === 'string' && (ctx.detail as unknown as string).length > 0
      ? (ctx.detail as unknown as string)
      : undefined
  ctx.stores.presets.update((p) => ({
    ...p,
    loading: true,
    status: { kind: 'loading', id: '', count: 0, error: '' },
    // A loaded preset replaces the draft, so text typed for the previous one is dropped.
    nameDraft: { edited: false, text: '' },
    blockDrafts: {},
    blockErrors: {}
  }))

  const res = (await ctx.resources['dev-server'].listPresets()) as {
    readonly presets?: readonly {
      readonly id: string
      readonly name: string
      readonly version?: string
      readonly description?: string
      readonly spec: IPresetSpec
      readonly files?: readonly IPresetRenderedFile[]
    }[]
  }

  /** Loaded preset entries from `/__part/presets`. */
  const entries = res.presets ?? []
  if (entries.length === 0) {
    const files = renderPresetFilesClient(DEFAULT_ECOMMERCE_PRESET)
    ctx.stores.presets.update((p) => ({
      ...p,
      loading: false,
      draft: DEFAULT_ECOMMERCE_PRESET,
      files,
      activeFile: files[0]?.path ?? '',
      status: { kind: 'offline', id: '', count: 0, error: '' }
    }))
    return
  }

  /** Summaries displayed in the preset switcher dropdown. */
  const summaries: IPresetSummary[] = entries.map((e) => ({
    id: e.id,
    name: e.name,
    version: e.version,
    description: e.description
  }))
  /** Selected preset entry matching `requestedId`, current `activeId`, or the first preset. */
  const currentId = requestedId ?? (ctx.stores.presets.get() as IPresetsState).activeId
  const chosen = entries.find((e) => e.id === currentId) ?? entries[0]
  /** Rendered preview files from server (falling back to client renderer). */
  const files =
    chosen.files && chosen.files.length > 0 ? chosen.files : renderPresetFilesClient(chosen.spec)

  /** Existing active file path preserved when still present in `files`. */
  const prevActive = (ctx.stores.presets.get() as IPresetsState).activeFile
  const nextActiveFile = files.some((f) => f.path === prevActive)
    ? prevActive
    : (files[0]?.path ?? '')

  ctx.stores.presets.update((p) => ({
    ...p,
    presets: summaries,
    activeId: chosen.id,
    draft: chosen.spec,
    files,
    activeFile: nextActiveFile,
    loading: false,
    status: { kind: 'loaded', id: chosen.id, count: files.length, error: '' }
  }))
}
