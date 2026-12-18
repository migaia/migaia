/** Plugins a preset may enable, as the service lists them (`preset.plugins`). */
import { defineHelper, resolveLocalizedText, type ILocalizedText } from '@migaia/part-host'
import type { ConsoleLocale } from './preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** One offered plugin. */
export type IPresetPlugin = {
  readonly id: string
  readonly title: ILocalizedText
  readonly description?: ILocalizedText
}

/** Plugins of one purpose; `single` when a project takes at most one of them. */
export type IPresetPluginGroup = {
  readonly id: string
  readonly single: boolean
  readonly plugins: readonly IPresetPlugin[]
}

/** Groups held by the catalog store; empty until the service answered. */
export function pluginGroupsOf(catalog: Readonly<Record<string, unknown>>) {
  return Array.isArray(catalog.presetPluginGroups)
    ? (catalog.presetPluginGroups as readonly IPresetPluginGroup[])
    : []
}

/** Names of the purposes the service groups plugins by; the fixed groups of `preset-plugins`. */
const GROUP_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  state: 'presets.group.state',
  data: 'presets.group.data',
  form: 'presets.group.form',
  chart: 'presets.group.chart',
  visual: 'presets.group.visual',
  behavior: 'presets.group.behavior'
}

/** Name of purpose `id`; a group this console does not know yet shows its id. */
export function groupTitle(id: string, locale: ConsoleLocale): string {
  /** Message of the purpose. */
  const key = GROUP_KEYS[id]
  return key === undefined ? id : tConsole(locale, key)
}

/** One line of a checklist. */
export type ICheckItem = {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly checked: boolean
}

/** Checklist line of an offered plugin or check. */
export function checkItem(
  choice: IPresetPlugin,
  chosen: ReadonlySet<string>,
  locale: ConsoleLocale
): ICheckItem {
  return {
    id: choice.id,
    title: pluginText(choice.title, locale, choice.id),
    description: pluginText(choice.description, locale, ''),
    checked: chosen.has(choice.id)
  }
}

/** Text of `value` in the reader's language, or `fallback`. */
export function pluginText(
  value: ILocalizedText | undefined,
  locale: ConsoleLocale,
  fallback: string
): string {
  return resolveLocalizedText(value, locale) || fallback
}

/** Names of the offered plugins by id. */
function pluginNames(
  groups: readonly IPresetPluginGroup[],
  locale: ConsoleLocale
): ReadonlyMap<string, string> {
  return new Map(
    groups.flatMap((group) =>
      group.plugins.map((plugin): [string, string] => [
        plugin.id,
        pluginText(plugin.title, locale, plugin.id)
      ])
    )
  )
}

/** The plugins of a preset by name, joined for one line of text; empty for none. */
export function pluginLine(
  groups: readonly IPresetPluginGroup[],
  plugins: unknown,
  locale: ConsoleLocale
): string {
  /** Names by id; a plugin no longer offered shows its id. */
  const names = pluginNames(groups, locale)
  return (Array.isArray(plugins) ? (plugins as readonly string[]) : [])
    .map((plugin) => names.get(plugin) ?? plugin)
    .join(locale === 'zh' ? '、' : ', ')
}

/**
 * `chosen` after plugin `id` is switched on or off. Switching one on in a one-plugin group takes
 * the place of the group's other plugin.
 */
export function withPlugin(
  groups: readonly IPresetPluginGroup[],
  chosen: readonly string[],
  id: string,
  on: boolean
): readonly string[] {
  /** Group holding the plugin. */
  const group = groups.find((entry) => entry.plugins.some((plugin) => plugin.id === id))
  /** Plugins that leave: the plugin itself and, in a one-plugin group, its neighbours. */
  const leaving = new Set(
    on && group?.single === true ? group.plugins.map((plugin) => plugin.id) : [id]
  )
  const kept = chosen.filter((entry) => !leaving.has(entry))
  return on ? [...kept, id] : kept
}

export default defineHelper({})
