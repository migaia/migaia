/** Pure audit command-to-message-key lookup table for `audit-format.ts`. */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleMessageKey } from '../messages/console.ts'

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
  'org.updateWorkspace': 'audit.verb.updateWorkspace',
  'org.deleteWorkspace': 'audit.verb.deleteWorkspace',
  'org.restoreWorkspace': 'audit.verb.restoreWorkspace',
  'org.createProject': 'audit.verb.createProject',
  'org.deleteProject': 'audit.verb.deleteProject',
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

/** Resolves the console message key for an audit command id and project context. */
export function resolveAuditVerbKey(rawCmd: string, hasProject: boolean): IConsoleMessageKey {
  const fallbackKey: IConsoleMessageKey = hasProject
    ? 'audit.verb.updateProject'
    : 'audit.verb.fallback'
  return AUDIT_VERB_KEYS[rawCmd] ?? fallbackKey
}

/**
 * Audit commands that change nothing a reader cares about: the editor ticket exchange, which always
 * follows an `editor.launch` entry that already reads "opened in the editor".
 */
const QUIET_COMMANDS: ReadonlySet<string> = new Set(['editor.redeem'])

/**
 * Whether an audit entry belongs in a recent-activity feed: accepted entries only (a refused
 * request changed nothing), without quiet commands. Accepted reads are not audited. The audit log
 * page lists every entry.
 */
export function isActivityEntry(entry: {
  readonly command?: unknown
  readonly outcome?: unknown
}): boolean {
  if (entry.outcome !== undefined && entry.outcome !== 'ok') return false
  return typeof entry.command !== 'string' || !QUIET_COMMANDS.has(entry.command)
}

export default defineHelper({})
