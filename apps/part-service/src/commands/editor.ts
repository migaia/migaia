import { SessionApp, type ICommandInput } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from '../failure.ts'
import { randomSecret, sha256Hex } from '../identity/crypto.ts'
import { registerExpiry, unregisterExpiry } from '../identity/expiry.ts'
import { readUser } from '../identity/principals.ts'
import type { IdentityServices } from '../identity/services.ts'
import type { IResolvedPrincipal, ITicketRecord } from '../identity/types.ts'
import type { ICatalogKv } from '../store.ts'
import { IdentityText, StoreKey } from '../text.ts'
import { IdentityTime } from '../identity/config.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/** Milliseconds of an ISO time. */
function ms(iso: string): number {
  return Date.parse(iso)
}

/**
 * Editor entry: `editor.launch` issues a 60-second ticket for the console user's project, and
 * `editor.redeem` (the editor app server, with its app client credential) turns it into an editor
 * session bound to that project. A ticket is read once and deleted whatever the outcome.
 */
export class EditorCommands {
  /** Shared identity services. */
  readonly #services: IdentityServices

  /** Binds the handlers. */
  constructor(services: IdentityServices) {
    this.#services = services
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'editor.launch': { run: (c, i: ICommandInput<'editor.launch'>) => this.launch(c, i) },
      'editor.redeem': {
        run: (c, i: ICommandInput<'editor.redeem'>) => this.redeem(c, i),
        queue: (kv, p, s, i) => this.#ticketKeys(kv, i)
      }
    }
  }

  /** Redeem queue key: the ticket's tenant (looked up outside the queue). */
  async #ticketKeys(kv: ICatalogKv, input: Readonly<Record<string, unknown>>): Promise<string[]> {
    /** Ticket. */
    const ticket =
      typeof input.ticket === 'string'
        ? await kv.json<ITicketRecord>(StoreKey.identity.ticket(sha256Hex(input.ticket)))
        : undefined
    return [ticket === undefined ? 'id/ticket-invalid' : StoreKey.tenant.scope(ticket.tenant)]
  }

  /** `editor.launch`: a ticket in the URL fragment of the editor origin. */
  async launch(
    context: ICommandContext,
    input: ICommandInput<'editor.launch'>
  ): Promise<ICommandOutcome> {
    /** Editor origin. */
    const origin = this.#services.config.origins.editor
    if (origin === undefined) throw new CatalogFailure(Code.commandUnknown)
    /** Parent session. */
    const parent = context.principal.session
    if (parent === undefined) throw new CatalogFailure(Code.authForbidden)
    /** Ticket. */
    const ticket = randomSecret()
    /** Key. */
    const key = StoreKey.identity.ticket(sha256Hex(ticket))
    /** Expiry. */
    const expiresAt = new Date(ms(context.now()) + IdentityTime.ticketMs).toISOString()
    await context.tx.put(key, {
      user: context.principal.id,
      tenant: context.scope.tenant as string,
      workspace: context.scope.workspace as string,
      project: input.project,
      origin,
      parent: parent.hash,
      expiresAt
    } satisfies ITicketRecord)
    await registerExpiry(context.tx, key, expiresAt)
    return {
      output: {
        url: IdentityText.launchLink(origin, ticket),
        expiresInSeconds: IdentityTime.ticketMs / 1000
      },
      targets: [{ module: input.project }]
    }
  }

  /** `editor.redeem`: every failure is the same `TICKET_INVALID`; the ticket is consumed first. */
  async redeem(
    context: ICommandContext,
    input: ICommandInput<'editor.redeem'>
  ): Promise<ICommandOutcome> {
    /** Key. */
    const key = StoreKey.identity.ticket(sha256Hex(input.ticket))
    /** Ticket. */
    const ticket = await context.tx.json<ITicketRecord>(key)
    if (ticket === undefined) throw new CatalogFailure(Code.ticketInvalid)
    await context.tx.remove(key)
    await unregisterExpiry(context.tx, key, ticket.expiresAt)
    if (ms(ticket.expiresAt) <= ms(context.now())) throw await this.#refuse(context, ticket)
    if (
      ticket.origin !== this.#services.config.origins.editor ||
      context.principal.appClient !== SessionApp.editor
    )
      throw await this.#refuse(context, ticket)
    if ((await this.#services.sessions.read(context.tx, ticket.parent)) === undefined)
      throw await this.#refuse(context, ticket)
    /** User. */
    const user = await readUser(context.tx, ticket.user)
    if (user === undefined) throw await this.#refuse(context, ticket)
    /** The user as principal, for the permission rules. */
    const asUser: IResolvedPrincipal = {
      ...context.principal,
      sort: 'user',
      id: user.id,
      actor: user.displayName
    }
    /** Project visibility. */
    const visible = await this.#services.checker.check(
      context.tx,
      {
        ...asUser,
        session: {
          hash: ticket.parent,
          record: {
            user: user.id,
            app: SessionApp.console,
            origin: '',
            device: '',
            source: '',
            createdAt: '',
            expiresAt: '',
            slidAt: ''
          }
        }
      },
      { kind: 'project', access: 'read' },
      { level: 'workspace', tenant: ticket.tenant, workspace: ticket.workspace },
      { project: ticket.project }
    )
    /** Access level. */
    const access = await this.#services.checker.editorAccess(
      context.tx,
      asUser,
      ticket.tenant,
      ticket.workspace,
      ticket.project
    )
    if (!visible.ok || access === undefined) throw await this.#refuse(context, ticket)
    await this.#audit(context, ticket, user.displayName, 'ok')
    /** Session. */
    const session = await this.#services.sessions.issue(context.tx, {
      user: user.id,
      app: SessionApp.editor,
      origin: ticket.origin,
      parent: ticket.parent,
      bound: { tenant: ticket.tenant, workspace: ticket.workspace, project: ticket.project },
      device: context.principal.device,
      source: context.principal.address
    })
    return {
      output: {
        user: { id: user.id, displayName: user.displayName },
        tenant: ticket.tenant,
        workspace: ticket.workspace,
        project: ticket.project,
        access
      },
      audit: null,
      session: { set: session.id, maxAgeSeconds: session.maxAgeSeconds }
    }
  }

  /**
   * Writes the redemption's audit record in the ticket's project scope, with the ticket's user as
   * principal (the caller is only the editor app client).
   */
  async #audit(
    context: ICommandContext,
    ticket: ITicketRecord,
    actor: string,
    outcome: 'ok' | 'rejected'
  ): Promise<void> {
    await this.#services.audit.append(
      context.tx,
      { tenant: ticket.tenant, workspace: ticket.workspace, project: ticket.project },
      {
        at: context.now(),
        principal: ticket.user,
        actor,
        authorKind: 'human',
        command: 'editor.redeem',
        action: 'command',
        targets: [{ module: ticket.project }],
        outcome,
        ...(outcome === 'rejected' ? { code: Code.ticketInvalid } : {}),
        credential: 'app-client'
      }
    )
  }

  /**
   * The refusal of a resolvable ticket: its failure audit is written in the same transaction, and
   * `keepWrites` commits it together with the ticket's deletion.
   */
  async #refuse(context: ICommandContext, ticket: ITicketRecord): Promise<CatalogFailure> {
    /** Ticket user, for the display name. */
    const user = await readUser(context.tx, ticket.user)
    await this.#audit(context, ticket, user?.displayName ?? ticket.user, 'rejected')
    return new CatalogFailure(Code.ticketInvalid, { keepWrites: true })
  }
}
