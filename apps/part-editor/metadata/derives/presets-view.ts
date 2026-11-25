/**
 * Presets page projection (`D13`): maps `stores/presets.ts` into Select options,
 * active preset spec, rendered preview files, and status text for `/studio/presets`.
 */
import { defineDerive } from '@migaia/part-host'
import type { IPresetsState } from '../stores/presets.ts'
import type { ISelectOption } from '../types.ts'

/** Projects preset switcher options and active preset view state. */
export function computePresetsView(stores: { readonly presets: IPresetsState }) {
  /** Current presets store snapshot. */
  const p = stores.presets
  /** Select options for switching between local `.preset.json` templates. */
  const presetOptions: ISelectOption[] = p.presets.map((item) => ({
    value: item.id,
    label: item.name ? `${item.name} (${item.id})` : item.id
  }))
  return {
    activeId: p.activeId,
    presetOptions,
    draft: p.draft,
    files: p.files,
    activeFile: p.activeFile,
    status: p.status,
    loading: p.loading
  }
}

export default defineDerive({
  reads: ['presets'],
  compute: 'computePresetsView'
})
