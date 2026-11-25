import type { IBlueprint, IPartNode } from '../types.ts'
import {
  childGroupKeys,
  groupValue,
  indexSide,
  jsonOf,
  NODE_GROUPS,
  type IIndexedSide
} from './merge.ts'

/** Who produced a change: a human, an agent, or a generator (importers, codegen). */
export type IAuthorKind = 'human' | 'agent' | 'generator'

/**
 * Supplementary origin data of an agent or generator change: the model name and a hash of the
 * intent. The author kind is a top-level audit field written by the server from the token.
 */
export type IProvenance = {
  readonly model?: string
  readonly intentHash?: string
}

/** One changed target of an audited write: an address and group, a blueprint, or a module name. */
export type IAuditTarget = {
  readonly address?: string
  readonly facet?: string
  readonly blueprint?: string
  readonly module?: string
}

/**
 * Actions the catalog audits; one record per write request. `command` is a write through the
 * command layer, `prune` a retention cleanup and `purge` a project purge.
 */
export const AuditAction = {
  changeset: 'changeset',
  publish: 'publish',
  promote: 'promote',
  rollback: 'rollback',
  token: 'token',
  upload: 'upload',
  env: 'env',
  command: 'command',
  prune: 'prune',
  purge: 'purge'
} as const

/** One audited action. */
export type AuditAction = keyof typeof AuditAction

/** Outcome of an audited request: done, refused, or cancelled before completion. */
export const AuditOutcome = { ok: 'ok', rejected: 'rejected', cancelled: 'cancelled' } as const

/** One audit outcome. */
export type AuditOutcome = keyof typeof AuditOutcome

/** Kind of credential a request used: a session, an agent token, a personal token or an app client. */
export const AuditCredential = {
  session: 'session',
  'agent-token': 'agent-token',
  'personal-token': 'personal-token',
  'app-client': 'app-client'
} as const

/** One credential kind. */
export type AuditCredential = keyof typeof AuditCredential

/**
 * Audit record of one write. `principal`, `actor` and `authorKind` come from the caller's token,
 * never from the request body. `tenant` is absent on account-level records; `workspace` and
 * `project` follow the command level; `command` names the command (absent for byte uploads and
 * retention cleanup); `code` is the refusal error code; `credentialId` is the token or session
 * record id, never the secret. Records carry no token, configuration value or source text.
 */
export type IAuditRecord = {
  readonly at: string
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly principal: string
  readonly actor: string
  readonly authorKind: IAuthorKind
  readonly command?: string
  readonly action: AuditAction
  readonly targets: readonly IAuditTarget[]
  readonly env?: string
  readonly provenance?: IProvenance
  readonly outcome: AuditOutcome
  readonly code?: string
  readonly credential?: AuditCredential
  readonly credentialId?: string
}

/** Changed groups of one address present on both sides, appended to `targets`. */
function diffAddress(
  before: IIndexedSide,
  after: IIndexedSide,
  address: string,
  targets: IAuditTarget[]
): void {
  /** The node on each side. */
  const beforeNode = before.index.get(address)?.node as IPartNode
  const afterNode = after.index.get(address)?.node as IPartNode
  for (const group of NODE_GROUPS)
    if (jsonOf(groupValue(beforeNode, group)) !== jsonOf(groupValue(afterNode, group)))
      targets.push({ address, facet: group })
  /** Child lists of each side. */
  const beforeLists = before.lists.get(address)
  const afterLists = after.lists.get(address)
  for (const key of childGroupKeys(beforeLists, afterLists))
    if (jsonOf(beforeLists?.get(key)) !== jsonOf(afterLists?.get(key)))
      targets.push({ address, facet: key })
}

/**
 * Changed `(address, group)` pairs between two versions of a blueprint, in document order: changed
 * groups and child lists of addresses on both sides, and `node` for added or removed addresses. A
 * missing side counts as an empty blueprint.
 */
export function auditTargets(
  before: IBlueprint | undefined,
  after: IBlueprint | undefined
): IAuditTarget[] {
  /** Indexed sides; undefined when absent. */
  const beforeSide = before === undefined ? undefined : indexSide(before)
  const afterSide = after === undefined ? undefined : indexSide(after)
  /** Collected targets. */
  const targets: IAuditTarget[] = []
  for (const entry of afterSide?.index.entries() ?? []) {
    if (beforeSide?.index.get(entry.address) === undefined)
      targets.push({ address: entry.address, facet: 'node' })
    else diffAddress(beforeSide, afterSide as IIndexedSide, entry.address, targets)
  }
  for (const entry of beforeSide?.index.entries() ?? [])
    if (afterSide?.index.get(entry.address) === undefined)
      targets.push({ address: entry.address, facet: 'node' })
  return targets
}
