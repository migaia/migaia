import type { AuditTrail } from '../audit.ts'
import type { IAfterCommit } from '../commands/context.ts'
import { CatalogFailure, Code } from '../failure.ts'
import type { CatalogStore } from '../store.ts'
import { IdentityText } from '../text.ts'
import { LoginGuard } from './accounts.ts'
import { type IIdentityConfig } from './config.ts'
import { InviteBook } from './invites.ts'
import { SlidingLimit } from './limits.ts'
import { DummyHash } from './password.ts'
import { PermissionChecker } from './permissions.ts'
import { SessionStore } from './sessions.ts'
import type { IMailMessage, IProjectFacts } from './types.ts'
import { WorkspaceRecords } from './workspaces.ts'
import { SIGN_IN, Time } from '../service-rules.ts'

/** Service log of identity; carries email keys and hash prefixes, never secrets or emails. */
export type IIdentityLog = (message: string, fields: Readonly<Record<string, unknown>>) => void

/**
 * Everything identity's command handlers share: configuration, the store and audit trail, the
 * permission checker, sessions, workspace records, invites, the sign-in guard and the sign-up
 * limits. Built once at startup; handler classes hold it as their only state.
 */
export class IdentityServices {
  /** Configuration. */
  readonly config: IIdentityConfig
  /** Store. */
  readonly store: CatalogStore
  /** Audit trail (mail failures are audited here). */
  readonly audit: AuditTrail
  /** Service log. */
  readonly log: IIdentityLog
  /** Sessions. */
  readonly sessions: SessionStore
  /** Workspace records. */
  readonly workspaces: WorkspaceRecords
  /** The permission gate. */
  readonly checker: PermissionChecker
  /** Invites. */
  readonly invites: InviteBook
  /** Sign-in lockout. */
  readonly guard = new LoginGuard()
  /** Dummy hash for unknown emails. */
  readonly dummy = new DummyHash()
  /** Sign-ups per email key. */
  readonly signupByEmail = new SlidingLimit(
    SIGN_IN.signUp.perEmail,
    SIGN_IN.signUp.emailTime * Time.minute
  )
  /** Sign-ups per source address. */
  readonly signupBySource = new SlidingLimit(
    SIGN_IN.signUp.perSource,
    SIGN_IN.signUp.sourceTime * Time.minute
  )

  /** Builds the services; the checker receives catalog-org's project facts port. */
  constructor(options: {
    readonly config: IIdentityConfig
    readonly store: CatalogStore
    readonly audit: AuditTrail
    readonly log: IIdentityLog
    readonly facts: IProjectFacts
  }) {
    this.config = options.config
    this.store = options.store
    this.audit = options.audit
    this.log = options.log
    this.sessions = new SessionStore(options.config.clock)
    this.workspaces = new WorkspaceRecords()
    this.checker = new PermissionChecker({
      facts: options.facts,
      workspaces: this.workspaces,
      origins: options.config.origins
    })
    this.invites = new InviteBook(this.workspaces, options.facts)
  }

  /** Service time in milliseconds. */
  now(): number {
    return this.config.clock()
  }

  /** Throws `MAILER_UNAVAILABLE` before any read or write when no mailer is configured. */
  requireMailer(): void {
    if (this.config.mailer === undefined) throw new CatalogFailure(Code.mailerUnavailable)
  }

  /**
   * Post-commit task sending one mail. A failure is reported to the service log and, when the mail
   * belongs to a tenant, to that tenant's audit as a rejected `mail` record; the command result
   * stays unchanged.
   */
  mail(message: IMailMessage, tenant?: string): IAfterCommit {
    return (signal) => this.#send(message, tenant, signal)
  }

  /** Sends one mail and reports a failure. */
  async #send(
    message: IMailMessage,
    tenant: string | undefined,
    signal: AbortSignal
  ): Promise<void> {
    try {
      await this.config.mailer?.send(message, signal)
    } catch (error) {
      this.log(IdentityText.mailFailed, { kind: message.kind, error: String(error) })
      if (tenant !== undefined)
        await this.store.transaction((tx) =>
          this.audit.append(
            tx,
            { tenant },
            {
              at: new Date(this.now()).toISOString(),
              principal: 'service',
              actor: 'service',
              authorKind: 'generator',
              action: 'command',
              command: 'mail',
              targets: [],
              outcome: 'rejected'
            }
          )
        )
    }
  }
}
