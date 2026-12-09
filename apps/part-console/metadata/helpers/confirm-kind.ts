/** Destructive console actions the shared confirm dialog can run. */
import { defineHelper } from '@migaia/part-host'
import type { IConsoleMessageKey } from '../messages/console.ts'

/** Actions the confirm dialog runs; `ui.confirmKind` holds one of these values. */
export const ConfirmKind = {
  /** Removes `confirmTarget` (a member principal) from the organization. */
  removeMember: 'removeMember',
  /** Revokes pending invite `confirmTarget` (an invite id). */
  revokeInvite: 'revokeInvite',
  /** Revokes the grant chosen in the grant dialog (`selectedMemberId` on `grantWorkspaceId`). */
  revokeGrant: 'revokeGrant',
  /** Deletes governance asset `confirmTarget` (`kind:id`) defined at scope `confirmScope`. */
  deleteAsset: 'deleteAsset',
  /** Promotes the open project's `promoteFromEnv` build into `promoteToEnv`. */
  promote: 'promote',
  /** Rolls the open project's `rollbackEnv` back to its previous build. */
  rollback: 'rollback',
  /** Signs out the signed-in user's session whose public id is `confirmTarget`. */
  revokeSession: 'revokeSession',
  /** Signs out every session of the signed-in user except the current one. */
  revokeOtherSessions: 'revokeOtherSessions',
  /** Revokes the signed-in user's personal token `confirmTarget` (a token id). */
  revokeToken: 'revokeToken'
} as const

export type ConfirmKind = keyof typeof ConfirmKind

/** Store states a request is built from. */
export type IConfirmState = {
  readonly session: Readonly<Record<string, unknown>>
  readonly ui: Readonly<Record<string, unknown>>
  readonly forms: Readonly<Record<string, unknown>>
}

/** Request one confirmed action sends, and the toast its success shows. */
export type IConfirmRequest = {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly done: IConsoleMessageKey
}

/** Whether `value` names a confirm action. */
export function isConfirmKind(value: unknown): value is ConfirmKind {
  return typeof value === 'string' && Object.hasOwn(ConfirmKind, value)
}

export default defineHelper({})
