/** Preset drawer: its title and submit label, and the plugins to choose, grouped by purpose. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { checkItem, groupTitle } from '../helpers/plugin-checklist.ts'
import { pluginGroupsOf } from '../helpers/preset-plugins.ts'
import { tConsole } from '../messages/console.ts'

/** Computes the preset drawer model. */
export function computePresetFormView(stores: {
  readonly session: Record<string, unknown>
  readonly forms: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const isEdit = String(stores.forms.presetEditing ?? '') !== ''
  const chosen = new Set(
    Array.isArray(stores.forms.presetPlugins) ? (stores.forms.presetPlugins as string[]) : []
  )
  const groups = pluginGroupsOf(stores.catalog).map((group) => ({
    id: group.id,
    title: groupTitle(group.id, locale),
    single: group.single,
    plugins: group.plugins.map((plugin) => checkItem(plugin, chosen, locale))
  }))
  return {
    isEdit,
    title: tConsole(locale, isEdit ? 'preset.editTitle' : 'preset.createBtn'),
    submitLabel: tConsole(locale, isEdit ? 'settings.saveBtn' : 'preset.createBtn'),
    groups,
    hasGroups: groups.length > 0
  }
}

export default defineDerive({
  reads: ['session', 'forms', 'catalog'],
  compute: 'computePresetFormView'
})
