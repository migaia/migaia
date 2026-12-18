/** Service commands that need a key, so a repeated request is not carried out twice. */
import { defineHelper } from '@migaia/part-host'

/**
 * Catalog command names that require an `idempotencyKey` inside `{ input }`. Kept by hand so the
 * bundle does not carry every command schema; `test/keyed-commands.test.ts` checks it against the
 * contract.
 */
export const IDEMPOTENT_COMMANDS: ReadonlySet<string> = new Set([
  'auth.logout',
  'auth.updateProfile',
  'auth.requestEmailChange',
  'auth.changePassword',
  'auth.setDefaultTenant',
  'auth.revokeSession',
  'auth.revokeOtherSessions',
  'auth.revokePersonalToken',
  'org.createTenant',
  'org.renameTenant',
  'org.invite',
  'org.resendInvite',
  'org.revokeInvite',
  'org.acceptInvite',
  'org.setMemberRole',
  'org.removeMember',
  'org.grant',
  'org.revoke',
  'org.createWorkspace',
  'org.updateWorkspace',
  'org.restoreWorkspace',
  'org.createProject',
  'org.updateProject',
  'org.archiveProject',
  'org.unarchiveProject',
  'org.deleteProject',
  'org.restoreProject',
  'material.create',
  'draft.save',
  'release.publish',
  'release.promote',
  'release.rollback',
  'asset.delete',
  'draft.checkpoint',
  'draft.restore'
])

export default defineHelper({})
