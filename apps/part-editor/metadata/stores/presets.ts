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

/** Shape of the studio presets store. */
export type IPresetsState = {
  readonly presets: readonly IPresetSummary[]
  readonly activeId: string
  readonly draft: IPresetSpec
  readonly files: readonly IPresetRenderedFile[]
  readonly activeFile: string
  readonly status: string
  readonly loading: boolean
  /** Preset name typed and not yet saved. */
  readonly nameDraft: IPresetNameDraft
  /** JSON text typed in each block card and not yet applied, by block key. */
  readonly blockDrafts: Readonly<Record<string, string>>
  /** Why the last apply of a block was refused, by block key. */
  readonly blockErrors: Readonly<Record<string, string>>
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
  status: '',
  loading: false,
  nameDraft: { edited: false, text: '' },
  blockDrafts: {},
  blockErrors: {}
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
