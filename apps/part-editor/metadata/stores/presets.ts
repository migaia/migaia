/**
 * Presets store: holds the local preset catalog, active editable `IPresetSpec`, selected block/file
 * preview cursor, live rendered files, save feedback, and the preset name and block texts typed in
 * the form but not yet applied.
 */
import { defineStore } from '@migaia/part-host'
import { DEFAULT_ECOMMERCE_PRESET, renderPresetFilesClient } from '../helpers/preset-ops.ts'
import type { IPresetRenderedFile, IPresetSpec, IPresetSummary } from '../types-ext.ts'

/** Preset name typed in the form; `edited` is false while the field shows the saved name. */
export type IPresetNameDraft = {
  readonly edited: boolean
  readonly text: string
}

/**
 * What the last preset action did, shown in the preview status line: `idle` (nothing yet),
 * `loading`, `offline` (built-in preset used), `loaded`, `saving`, `previewing`, `saved`,
 * `previewed`, or `local` (the server refused, the client preview stays).
 */
export type IPresetStatusKind =
  | 'idle'
  | 'loading'
  | 'offline'
  | 'loaded'
  | 'saving'
  | 'previewing'
  | 'saved'
  | 'previewed'
  | 'local'

/** Last preset action with its preset id, rendered file count and server error, when they apply. */
export type IPresetStatus = {
  readonly kind: IPresetStatusKind
  readonly id: string
  readonly count: number
  readonly error: string
}

/** Shape of the studio presets store. */
export type IPresetsState = {
  readonly presets: readonly IPresetSummary[]
  readonly activeId: string
  readonly draft: IPresetSpec
  readonly files: readonly IPresetRenderedFile[]
  readonly activeFile: string
  readonly status: IPresetStatus
  readonly loading: boolean
  /** Preset name typed and not yet saved. */
  readonly nameDraft: IPresetNameDraft
  /** JSON text typed in each block card and not yet applied, by block key. */
  readonly blockDrafts: Readonly<Record<string, string>>
  /** Why the last apply of a block was refused, by block key. */
  readonly blockErrors: Readonly<Record<string, string>>
  /** True while the page asks whether to drop unsaved edits for a switch or reload. */
  readonly discardOpen: boolean
  /** Preset id the asked-about switch or reload would load. */
  readonly pendingLoad: string
}

/** Initial state of the presets store seeded with `ecommerce-admin` defaults. */
export const initial: IPresetsState = {
  presets: [
    { id: 'ecommerce-admin', name: 'E-Commerce Admin', version: '1.0.0' },
    { id: 'minimal-app', name: 'Minimal App', version: '1.0.0' }
  ],
  activeId: 'ecommerce-admin',
  draft: DEFAULT_ECOMMERCE_PRESET,
  files: renderPresetFilesClient(DEFAULT_ECOMMERCE_PRESET),
  activeFile: 'part.config.ts',
  status: { kind: 'idle', id: '', count: 0, error: '' },
  loading: false,
  nameDraft: { edited: false, text: '' },
  blockDrafts: {},
  blockErrors: {},
  discardOpen: false,
  pendingLoad: ''
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
