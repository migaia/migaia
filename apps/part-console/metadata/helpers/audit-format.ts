/**
 * Pure audit-sentence formatter (`<= 75` lines): resolves display names and accurate object types
 * (project vs workspace vs tenant) from `messages/console.ts` via `@migaia/part-runtime`.
 */
import { defineHelper } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps catalog audit command IDs to message keys in `messages/console.ts`. */
const AUDIT_VERB_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  'auth.signup': 'audit.verb.signup',
  'auth.login': 'audit.verb.login',
  'auth.logout': 'audit.verb.logout',
  'auth.createPersonalToken': 'audit.verb.createToken',
  'org.createTenant': 'audit.verb.createTenant',
  'org.renameTenant': 'audit.verb.renameTenant',
  'org.inviteMember': 'audit.verb.inviteMember',
  'org.invite': 'audit.verb.inviteMember',
  'org.acceptInvite': 'audit.verb.acceptInvite',
  'org.createWorkspace': 'audit.verb.createWorkspace',
  'org.createProject': 'audit.verb.createProject',
  'org.updateProject': 'audit.verb.updateProject',
  'org.copyProject': 'audit.verb.copyProject',
  'project.copy': 'audit.verb.copyProject',
  'tree.push': 'audit.verb.treePush',
  'build.create': 'audit.verb.build',
  'delivery.build': 'audit.verb.build',
  'delivery.publish': 'audit.verb.publish',
  'delivery.promote': 'audit.verb.promote',
  'delivery.rollback': 'audit.verb.rollback',
  'env.publish': 'audit.verb.publish',
  'env.promote': 'audit.verb.promote',
  'env.rollback': 'audit.verb.rollback',
  'preset.create': 'audit.verb.createPreset',
  'material.create': 'audit.verb.createMaterial',
  'editor.launch': 'audit.verb.launchEditor'
}

/**
 * Formats one audit event into a localized sentence with display names and accurate nouns
 * (F-activity).
 */
export function formatAuditSentence(
  entry: {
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
  },
  locale: string,
  nameLookup?: ReadonlyMap<string, string>
): string {
  const rawCmd = (entry.command || entry.action || '').trim()
  const hasProject = Boolean(entry.project || entry.projectTitle)
  const fallbackKey: IConsoleMessageKey = hasProject
    ? 'audit.verb.updateProject'
    : 'audit.verb.fallback'
  const verb = tConsole(locale, AUDIT_VERB_KEYS[rawCmd] ?? fallbackKey)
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
  const target = rawTarget !== '' && !/^[a-z0-9]{16,}$/i.test(rawTarget) ? (nameLookup?.get(rawTarget) ?? fallbackTarget) : ''
  return target !== ''
    ? formatMessage(tConsole(locale, 'audit.sentenceWithTarget'), { actor, verb, target })
    : formatMessage(tConsole(locale, 'audit.sentence'), { actor, verb })
}

export default defineHelper({})
