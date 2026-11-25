import type { CommandLevel } from '@migaia/part-contract/commands'
import type { IAuditTarget } from '@migaia/part-contract'
import type { IAuditPrincipal, IAuditScope } from '../failure.ts'
import type { IResolvedPrincipal } from '../identity/types.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'

/** Route scope of one command call: the exit level and the ids the URL carried. */
export type ICommandScope = {
  readonly level: CommandLevel
  readonly tenant?: string
  readonly workspace?: string
  /** Name of the command being checked; identity applies per-command editor-session rules. */
  readonly command?: string
}

/** What every command handler receives; nothing else is reachable from a handler. */
export type ICommandContext = {
  readonly tx: ICatalogKv
  readonly store: CatalogStore
  readonly principal: IResolvedPrincipal
  readonly scope: ICommandScope
  readonly signal: AbortSignal
  /** Service clock as an ISO string; the only clock handlers read. */
  readonly now: () => string
}

/** Session headers a handler hands to the exit; the session id never enters JSON. */
export type ISessionHeaders = {
  readonly set?: string
  readonly maxAgeSeconds?: number
  readonly clear?: boolean
}

/** A task run after the command transaction commits; failures are reported, never rethrown. */
export type IAfterCommit = (signal: AbortSignal) => Promise<void>

/**
 * Result of one handler: the output, audit targets, where the audit goes (defaults to the route
 * scope; `null` writes none), session headers and post-commit tasks.
 */
export type ICommandOutcome<TOutput = unknown> = {
  readonly output: TOutput
  readonly targets?: readonly IAuditTarget[]
  readonly audit?: IAuditScope | null
  /** Resolved user principal for success audits on public account commands. */
  readonly auditPrincipal?: IAuditPrincipal
  readonly session?: ISessionHeaders
  readonly afterCommit?: readonly IAfterCommit[]
  /** Extra response headers (none carry secrets except the session headers above). */
  readonly headers?: Readonly<Record<string, string>>
}

/** Queue keys of one call, computed before the transaction (outside the queue). */
export type IQueueKeys = (
  kv: ICatalogKv,
  principal: IResolvedPrincipal,
  scope: ICommandScope,
  input: Readonly<Record<string, unknown>>
) => Promise<readonly string[]>

/** One registered handler: the run function and, when the level default does not fit, its keys. */
export type ICommandHandler = {
  readonly run: (context: ICommandContext, input: never) => Promise<ICommandOutcome>
  readonly queue?: IQueueKeys
}

/** Handler table by command name. */
export type ICommandHandlers = Readonly<Record<string, ICommandHandler>>
