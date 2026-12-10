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

/** Resolves the console message key for an audit command id and project context. */
export function resolveAuditVerbKey(rawCmd: string, hasProject: boolean): IConsoleMessageKey {
  const fallbackKey: IConsoleMessageKey = hasProject
    ? 'audit.verb.updateProject'
    : 'audit.verb.fallback'
  return AUDIT_VERB_KEYS[rawCmd] ?? fallbackKey
}

/**
 * Whether an audit entry belongs in a recent-activity feed: only accepted actions, and among
 * commands only those with a verb above. A refused request or an unlisted command (a read, an
 * editor ticket redeem) would otherwise read as "updated …". The audit log page lists every entry.
 */
export function isActivityEntry(entry: {
  readonly command?: unknown
  readonly outcome?: unknown
}): boolean {
  if (entry.outcome !== undefined && entry.outcome !== 'ok') return false
  return (
    typeof entry.command !== 'string' || entry.command === '' || entry.command in AUDIT_VERB_KEYS
  )
}

export default defineHelper({})
