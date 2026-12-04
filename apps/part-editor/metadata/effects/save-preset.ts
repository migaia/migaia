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
  /** Target preset spec to preview or persist. */
  const spec = detail?.preset ?? (ctx.stores.presets.get() as IPresetsState).draft
  /** True when persisting to `project/platform/presets/<id>.preset.json`. */
  const shouldSave = detail?.save !== false
  /** Client-rendered files shown while the server renders. */
  const clientFiles = startPresetEdit(ctx, spec, shouldSave)
  /** Server answer. */
  const res = await ctx.resources['dev-server'].savePreset({
    id: spec.id,
    spec,
    previewOnly: !shouldSave
  })
  finishPresetEdit(ctx, spec, shouldSave, clientFiles, res as IPresetWriteResult)
}

/** Effect context of any effect that previews or saves a preset. */
type IPresetWriteContext =
  | IProjectEffectContext<'save-preset'>
  | IProjectEffectContext<'apply-preset-block'>

/** Dev server answer to a preset preview or save. */
export type IPresetWriteResult = {
  readonly ok: boolean
  readonly files?: readonly IPresetRenderedFile[]
  readonly error?: string
}

/**
 * Makes `spec` the active preset draft with client-rendered preview files before the dev server
 * renders or saves it; returns those files.
 */
export function startPresetEdit(
  ctx: IPresetWriteContext,
  spec: IPresetSpec,
  shouldSave: boolean
): readonly IPresetRenderedFile[] {
  /** Immediate optimistic client-rendered preview files. */
  const clientFiles = renderPresetFilesClient(spec)
  ctx.stores.presets.update((p) => ({
    ...p,
    draft: spec,
    files: clientFiles,
    status: shouldSave ? `Saving ${spec.id}.preset.json…` : `Previewing ${spec.id}…`
  }))
  return clientFiles
}

/**
 * Shows the dev server's rendered files for `spec`, or keeps `clientFiles` when it sent none, and
 * keeps the open preview file when it still exists.
 */
export function finishPresetEdit(
  ctx: IPresetWriteContext,
  spec: IPresetSpec,
  shouldSave: boolean,
  clientFiles: readonly IPresetRenderedFile[],
  res: IPresetWriteResult
): void {
  /** Server-rendered files when available, otherwise optimistic client files. */
  const nextFiles = res.files && res.files.length > 0 ? res.files : clientFiles
  /** Preview file open before the edit. */
  const activeFile = (ctx.stores.presets.get() as IPresetsState).activeFile
  /** Preserved or fallback active preview file path. */
  const nextActiveFile = nextFiles.some((f) => f.path === activeFile)
    ? activeFile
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
