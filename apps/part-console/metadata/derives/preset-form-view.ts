/** Preset drawer: its title and submit label, and the plugins to choose, grouped by purpose. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { pluginGroupsOf, pluginText } from '../helpers/preset-plugins.ts'
import { tConsole } from '../messages/console.ts'

/** Message key union accepted by `tConsole`. */
type IConsoleKey = Parameters<typeof tConsole>[1]

/** Names of the purposes the service groups plugins by; the fixed groups of `preset-plugins`. */
const GROUP_KEYS: Readonly<Record<string, IConsoleKey>> = {
  state: 'presets.group.state',
  data: 'presets.group.data',
  form: 'presets.group.form',
  chart: 'presets.group.chart',
  visual: 'presets.group.visual',
  behavior: 'presets.group.behavior'
}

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
  const groups = pluginGroupsOf(stores.catalog).map((group) => {
    /** Name of the purpose; a group this console does not know yet shows its id. */
    const key = GROUP_KEYS[group.id]
    return {
      id: group.id,
      title: key === undefined ? group.id : tConsole(locale, key),
      single: group.single,
      plugins: group.plugins.map((plugin) => ({
        id: plugin.id,
        title: pluginText(plugin.title, locale, plugin.id),
        description: pluginText(plugin.description, locale, ''),
        checked: chosen.has(plugin.id)
      }))
    }
  })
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
