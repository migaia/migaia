/** Reasons a policy refuses something, as sentences. */
import { defineHelper, resolveLocalizedText, type ILocalizedText } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import type { ConsoleLocale } from './preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** One refusal of the service. */
export type IPolicyBlocker = {
  readonly code: string
  readonly policy?: string
  readonly plugin?: string
  readonly check?: string
  readonly title?: ILocalizedText
}

/** Sentence of each reason; `{name}` is the plugin or check. */
const REASONS: Readonly<Record<string, IConsoleMessageKey>> = {
  pluginNotAllowed: 'policy.pluginNotAllowed',
  checkFailed: 'policy.checkFailed',
  checkUnknown: 'policy.checkUnknown',
  noCheckedBuild: 'policy.noCheckedBuild',
  approvalNeeded: 'policy.approvalNeeded',
  approvalPending: 'policy.approvalPending',
  approvalRejected: 'policy.approvalRejected',
  ownRequest: 'policy.ownRequest'
}

/** Refusals in `value`; none when it is not a list. */
export function blockersOf(value: unknown): readonly IPolicyBlocker[] {
  return Array.isArray(value) ? (value as readonly IPolicyBlocker[]) : []
}

/** Sentence of one refusal. */
export function blockerText(blocker: IPolicyBlocker, locale: ConsoleLocale): string {
  return formatMessage(tConsole(locale, REASONS[blocker.code] ?? 'err.policyRefused'), {
    name: resolveLocalizedText(blocker.title, locale) || (blocker.plugin ?? blocker.check ?? '')
  })
}

/** Which policy asks for it; empty when no policy is named. */
export function blockerPolicy(blocker: IPolicyBlocker, locale: ConsoleLocale): string {
  return blocker.policy === undefined
    ? ''
    : formatMessage(tConsole(locale, 'policy.from'), { name: blocker.policy })
}

/** All refusals as one line of text; undefined for none. */
export function blockersLine(value: unknown, locale: ConsoleLocale): string | undefined {
  /** Sentences, each with its policy. */
  const lines = blockersOf(value).map((blocker) =>
    [blockerText(blocker, locale), blockerPolicy(blocker, locale)].filter(Boolean).join(' ')
  )
  return lines.length === 0 ? undefined : lines.join(tConsole(locale, 'policy.separator'))
}

export default defineHelper({})
