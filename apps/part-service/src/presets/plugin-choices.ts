/**
 * Plugins a preset may enable: the list its form shows and the check a save passes. Both read the
 * rules unit `preset-plugins`, so a plugin is offered and accepted by the same rule.
 */
import { type ILocalizedText, type IRule, STARTER_PLUGINS } from '@migaia/part-host'
import presetPlugins from '../../metadata/rules/preset-plugins.ts'
import { OrgText } from '../text.ts'

/** One plugin the form lists. */
export type IPluginChoice = {
  readonly id: string
  readonly title: ILocalizedText
  readonly description?: ILocalizedText
}

/** Plugins of one purpose; `single` when a project takes at most one of them. */
export type IPluginChoiceGroup = {
  readonly id: string
  readonly single: boolean
  readonly plugins: readonly IPluginChoice[]
}

/** Groups that take one plugin. */
const ONE_OF: ReadonlySet<string> = new Set(presetPlugins.rules.oneOf.value)

/** The offered plugins of one group of the rules unit. */
function choicesOf(rules: Readonly<Record<string, IRule>>): readonly IPluginChoice[] {
  return Object.entries(rules)
    .filter(([, rule]) => rule.value === true)
    .map(([id, { title, description }]) => ({
      id,
      title,
      ...(description === undefined ? {} : { description })
    }))
}

/** Groups in form order. */
export const PLUGIN_CHOICE_GROUPS: readonly IPluginChoiceGroup[] = Object.entries(
  presetPlugins.rules.choices
).map(([id, rules]) => ({ id, single: ONE_OF.has(id), plugins: choicesOf(rules) }))

/** Group of each offered plugin; base plugins, which every project has anyway, have none. */
const GROUP_OF: ReadonlyMap<string, IPluginChoiceGroup | undefined> = new Map([
  ...STARTER_PLUGINS.map((id): [string, undefined] => [id, undefined]),
  ...PLUGIN_CHOICE_GROUPS.flatMap((group) =>
    group.plugins.map((plugin): [string, IPluginChoiceGroup] => [plugin.id, group])
  )
])

/** Why a preset cannot enable `plugins`, or undefined when it can. */
export function pluginChoiceProblem(plugins: readonly string[]): string | undefined {
  /** Plugin taken so far in each one-plugin group. */
  const taken = new Map<string, string>()
  for (const id of plugins) {
    if (!GROUP_OF.has(id)) return OrgText.presetPluginUnknown(id)
    /** Group that takes one plugin, if the plugin is in one. */
    const group = GROUP_OF.get(id)
    if (group?.single !== true) continue
    /** Other plugin of the group. */
    const other = taken.get(group.id)
    if (other !== undefined && other !== id) return OrgText.presetPluginsSameJob(other, id)
    taken.set(group.id, id)
  }
  return undefined
}
