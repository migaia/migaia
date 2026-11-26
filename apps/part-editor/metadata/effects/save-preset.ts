/**
 * Updates the active preset draft, previews generated files via `POST /__part/presets/preview`, and
 * persists edited presets to disk via `POST /__part/presets/:id`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { renderPresetFilesClient } from '../helpers/preset-ops.ts'
import type { IPresetsState } from '../stores/presets.ts'
import type { IPresetRenderedFile, IPresetSpec } from '../types-ext.ts'

export default defineEffect({
  run: 'savePreset',
  writes: ['presets'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Applies a preset edit (live preview or disk save) and refreshes rendered preview files. */
export async function savePreset(ctx: IProjectEffectContext<'save-preset'>): Promise<void> {
  /** Incoming edit payload (`{ preset, save? }` or empty to save current draft). */
  const detail = ctx.detail as
    | { readonly preset?: IPresetSpec; readonly save?: boolean }
    | undefined
  /** Current presets store state. */
  const current = ctx.stores.presets.get() as IPresetsState
  /** Target preset spec to preview or persist. */
  const spec = detail?.preset ?? current.draft
  /** True when persisting to `project/platform/presets/<id>.preset.json`. */
  const shouldSave = detail?.save !== false
  /** Immediate optimistic client-rendered preview files. */
  const clientFiles = renderPresetFilesClient(spec)

  ctx.stores.presets.update((p) => ({
    ...p,
    draft: spec,
    files: clientFiles,
    status: shouldSave ? `Saving ${spec.id}.preset.json…` : `Previewing ${spec.id}…`
  }))

  const res = (await ctx.resources['dev-server'].savePreset({
    id: spec.id,
    spec,
    previewOnly: !shouldSave
  })) as {
    readonly ok: boolean
    readonly files?: readonly IPresetRenderedFile[]
    readonly error?: string
  }

  /** Server-rendered files when available, otherwise optimistic client files. */
  const nextFiles = res.files && res.files.length > 0 ? res.files : clientFiles
  /** Preserved or fallback active preview file path. */
  const nextActiveFile = nextFiles.some((f) => f.path === current.activeFile)
    ? current.activeFile
    : (nextFiles[0]?.path ?? '')
  ctx.stores.presets.update((p) => ({
    ...p,
    draft: spec,
    files: nextFiles,
    activeFile: nextActiveFile,
    status: res.ok
      ? shouldSave
        ? `Saved ${spec.id}.preset.json (${nextFiles.length} files)`
        : `Preview updated (${nextFiles.length} files)`
      : `Preview updated locally (${res.error ?? 'save unavailable'})`
  }))
}
