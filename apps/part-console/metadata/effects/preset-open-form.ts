/** Opens the preset drawer: empty for a new preset, filled for the preset named by the event. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { pluginGroupsOf } from '../helpers/preset-plugins.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: {
    readonly ui: IMutableStore
    readonly forms: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Preset fields the form edits. */
type IPreset = {
  readonly id?: string
  readonly name?: string
  readonly defaultPlugins?: readonly string[]
}

/**
 * Fills the form from the listed preset `detail.value`, or empties it without one. A plugin the
 * platform no longer offers is left out, since a save naming it would be refused.
 */
export async function runPresetOpenForm(ctx: ICtx): Promise<void> {
  const catalog = ctx.stores.catalog.get()
  const id = ctx.detail?.value ?? ''
  const saved = (
    Array.isArray(catalog.presets) ? (catalog.presets as readonly IPreset[]) : []
  ).find((preset) => id !== '' && preset.id === id)
  if (id !== '' && saved === undefined) return
  const offered = new Set(
    pluginGroupsOf(catalog).flatMap((group) => group.plugins.map((plugin) => plugin.id))
  )
  ctx.stores.forms.setField('presetEditing', id)
  ctx.stores.forms.setField('presetId', id)
  ctx.stores.forms.setField('presetName', saved?.name ?? '')
  ctx.stores.forms.setField(
    'presetPlugins',
    (saved?.defaultPlugins ?? []).filter((plugin) => offered.has(plugin))
  )
  for (const field of ['dialogNameError', 'dialogSlugError', 'dialogWorkspaceError', 'dialogError'])
    ctx.stores.ui.setField(field, '')
  ctx.stores.ui.setField('createPresetOpen', true)
}

export default defineEffect({
  run: 'runPresetOpenForm',
  reads: ['catalog'],
  writes: ['ui', 'forms']
})
