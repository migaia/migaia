/** Pure audit-sentence formatter resolving actor/target names via `messages/console.ts`. */
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { resolveAuditVerbKey } from './audit-verbs.ts'
import { tConsole } from '../messages/console.ts'

/** Normalized audit record shape accepted by `formatAuditSentence`. */
export type IAuditSentenceEntry = {
  readonly command?: string
  readonly action?: string
  readonly actor?: string
  readonly actorName?: string
  readonly target?: string
  readonly targetName?: string
  readonly project?: string
  readonly projectTitle?: string
  readonly workspace?: string
  readonly workspaceTitle?: string
}

/** Formats one audit event into a localized sentence with display names and accurate nouns. */
export function formatAuditSentence(
  entry: IAuditSentenceEntry,
  locale: string,
  nameLookup?: ReadonlyMap<string, string>
): string {
  const rawCmd = (entry.command || entry.action || '').trim()
  const hasProject = Boolean(entry.project || entry.projectTitle)
  const verb = tConsole(locale, resolveAuditVerbKey(rawCmd, hasProject))
  const rawActor = (entry.actorName || entry.actor || '').trim()
  const actor =
    rawActor !== '' && !/^[a-z0-9]{16,}$/i.test(rawActor)
      ? (nameLookup?.get(rawActor) ?? rawActor)
      : tConsole(locale, 'audit.defaultActor')
  const rawTarget = (
    entry.projectTitle ||
    entry.project ||
    entry.workspaceTitle ||
    entry.workspace ||
    entry.targetName ||
    entry.target ||
    ''
  ).trim()
  const fallbackTarget =
    rawTarget === 'studio'
      ? tConsole(locale, 'audit.targetEditor')
      : rawTarget === 'presets'
        ? tConsole(locale, 'audit.targetPresets')
        : rawTarget
  const target =
    rawTarget !== '' && !/^[a-z0-9]{16,}$/i.test(rawTarget)
      ? (nameLookup?.get(rawTarget) ?? fallbackTarget)
      : ''
  return target !== ''
    ? formatMessage(tConsole(locale, 'audit.sentenceWithTarget'), { actor, verb, target })
    : formatMessage(tConsole(locale, 'audit.sentence'), { actor, verb })
}

export default defineHelper({})
