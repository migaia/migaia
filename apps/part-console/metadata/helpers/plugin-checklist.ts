/** Offered plugins and checks as checklist lines, grouped by purpose. */
import { defineHelper } from '@migaia/part-host'
import type { ConsoleLocale } from './preferences.ts'
import { pluginText, type IPresetPlugin } from './preset-plugins.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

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

export default defineHelper({})
