/** Switches one plugin of the preset form on or off. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { pluginGroupsOf, withPlugin } from '../helpers/preset-plugins.ts'

type ICtx = {
  readonly detail?: { readonly value?: string; readonly checked?: boolean }
  readonly stores: { readonly forms: IMutableStore; readonly catalog: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Applies the change; in a one-plugin group the new plugin takes the place of the other. */
export async function runPresetTogglePlugin(ctx: ICtx): Promise<void> {
  const id = ctx.detail?.value
  if (!id) return
  const chosen = ctx.stores.forms.get().presetPlugins
  ctx.stores.forms.setField(
    'presetPlugins',
    withPlugin(
      pluginGroupsOf(ctx.stores.catalog.get()),
      Array.isArray(chosen) ? (chosen as readonly string[]) : [],
      id,
      ctx.detail?.checked === true
    )
  )
}

export default defineEffect({
  run: 'runPresetTogglePlugin',
  reads: ['forms', 'catalog'],
  writes: ['forms']
})
