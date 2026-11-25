/**
 * Presets store: holds the local preset catalog, active editable `IPresetSpec`,
 * selected block/file preview cursor, live rendered files, and save feedback (`D13`).
 */
import { defineStore } from '@migaia/part-host'
import { DEFAULT_ECOMMERCE_PRESET, renderPresetFilesClient } from '../helpers/preset-ops.ts'
import type { IPresetRenderedFile, IPresetSpec, IPresetSummary } from '../types-ext.ts'

/** Shape of the studio presets store. */
export type IPresetsState = {
  readonly presets: readonly IPresetSummary[]
  readonly activeId: string
  readonly draft: IPresetSpec
  readonly files: readonly IPresetRenderedFile[]
  readonly activeFile: string
  readonly status: string
  readonly loading: boolean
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
  loading: false
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
