/** Audit record shapes and action enums shared across catalog commands and services. */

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

/** One changed target of an audited write: an address and facet, a file path, or a module name. */
export type IAuditTarget = {
  readonly address?: string
  readonly facet?: string
  readonly file?: string
  readonly page?: string
  readonly module?: string
  readonly env?: string
}

/**
 * Actions the catalog audits; one record per write request. `command` is a write through the
 * command layer, `prune` a retention cleanup, and `purge` a project purge.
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

/** Kind of credential a request used: a session, an agent token, a personal token, or an app client. */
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
 * never from the request body. Records carry no token, configuration value or source text.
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
