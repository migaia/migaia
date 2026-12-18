import { isPlatformId } from '@migaia/part-contract'
import { readMonorepo } from '../toolchain-input.ts'
import {
  GrantAccess,
  MailKind,
  TenantRole,
  type ICommandInput
} from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from '../failure.ts'
import { tenantSummary } from '../identity/accounts.ts'
import { issueAgentToken, removeAgentTokens } from '../identity/agents.ts'
import { backfillDemoReadAccess, checkDemoPrivacyScope } from '../identity/demo-access.ts'
import { emailKeyOf, normalizeEmail } from '../identity/email.ts'
import {
  addGrant,
  grantsOf,
  holdersOf,
  readGrant,
  removeGrantAccess,
  removeGrantsOf
} from '../identity/grants.ts'
import { inviteSummary } from '../identity/invites.ts'
import { removePersonalTokensOf } from '../identity/personal-tokens.ts'
import {
  freshPrincipalId,
  readAgent,
  readUser,
  writeAgent,
  writeOrg
} from '../identity/principals.ts'
import type { IdentityServices } from '../identity/services.ts'
import {
  deleteMembership,
  hasOtherOwner,
  holderKindIn,
  promoteTenant,
  resolveTenant,
  tenantRoleOf,
  writeMembership
} from '../identity/tenants.ts'
import type {
  IInviteRecord,
  IMembership,
  IScopeShape,
  IUserRecord,
  IWorkspaceRecord
} from '../identity/types.ts'
import { secondsUntil } from '../project-core.ts'
import {
  deletedWorkspaces,
  restoreWorkspace,
  trashWorkspace,
  workspaceContents,
  workspaceQueueKeys
} from '../workspace-trash.ts'
import type { ICatalogKv } from '../store.ts'
import {
  liveCount,
  purgeDeletedProjects,
  removeTenantData,
  tenantProjects,
  workspaceProjects
} from '../tenant-delete.ts'
import { IdentityText, StoreKey } from '../text.ts'
import type {
  ICommandContext,
  ICommandHandlers,
  ICommandOutcome,
  ICommandScope
} from './context.ts'

/** Milliseconds of an ISO time. */
function ms(iso: string): number {
  return Date.parse(iso)
}

/** Route tenant of a tenant- or workspace-level context. */
function tenantOf(context: ICommandContext): string {
  return context.scope.tenant as string
}

/**
 * Valid pairing of an access value with a scope shape: admin only on workspaces, publish only on
 * projects.
 */
function accessFitsScope(access: GrantAccess, scope: IScopeShape): boolean {
  if (access === GrantAccess.admin) return scope.project === undefined
  if (access === GrantAccess.publish) return scope.project !== undefined
  return true
}

/** Workspace summary of a record with `can`. */
function workspaceSummary(
  record: IWorkspaceRecord,
  can: { readonly read: boolean; readonly write: boolean; readonly admin: boolean }
): Record<string, unknown> {
  return {
    id: record.id,
    title: record.title,
    ...(record.description === undefined ? {} : { description: record.description }),
    ...(record.monorepo === undefined
      ? {}
      : {
          monorepo: {
            scope: record.monorepo.scope,
            packageManager: record.monorepo.toolchain.packageManager ?? 'pnpm'
          }
        }),
    can
  }
}

/**
 * Tenant, member, invite, grant, agent and workspace commands (`org.*` owned by identity). Each
 * handler is a method; `table()` exposes them as forwarding arrows.
 */
export class OrgCommands {
  /** Shared identity services. */
  readonly #services: IdentityServices

  /** Binds the handlers. */
  constructor(services: IdentityServices) {
    this.#services = services
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'org.createTenant': {
        run: (c, i: ICommandInput<'org.createTenant'>) => this.createTenant(c, i)
      },
      'org.acceptInvite': {
        run: (c, i: ICommandInput<'org.acceptInvite'>) => this.acceptInvite(c, i),
        queue: (kv, p, s, i) => this.#inviteKeys(kv, i)
      },
      'org.leaveTenant': { run: (c) => this.leaveTenant(c) },
      'org.deleteTenant': {
        run: (c, i: ICommandInput<'org.deleteTenant'>) => this.deleteTenant(c, i)
      },
      'org.renameTenant': {
        run: (c, i: ICommandInput<'org.renameTenant'>) => this.renameTenant(c, i)
      },
      'org.invite': { run: (c, i: ICommandInput<'org.invite'>) => this.invite(c, i) },
      'org.resendInvite': {
        run: (c, i: ICommandInput<'org.resendInvite'>) => this.resendInvite(c, i)
      },
      'org.revokeInvite': {
        run: (c, i: ICommandInput<'org.revokeInvite'>) => this.revokeInvite(c, i)
      },
      'org.listInvites': {
        run: (c, i: ICommandInput<'org.listInvites'>) => this.listInvites(c, i)
      },
      'org.members': { run: (c, i: ICommandInput<'org.members'>) => this.members(c, i) },
      'org.setMemberRole': {
        run: (c, i: ICommandInput<'org.setMemberRole'>) => this.setMemberRole(c, i)
      },
      'org.removeMember': {
        run: (c, i: ICommandInput<'org.removeMember'>) => this.removeMember(c, i)
      },
      'org.createPrincipal': {
        run: (c, i: ICommandInput<'org.createPrincipal'>) => this.createPrincipal(c, i)
      },
      'org.issueToken': { run: (c, i: ICommandInput<'org.issueToken'>) => this.issueToken(c, i) },
      'org.createWorkspace': {
        run: (c, i: ICommandInput<'org.createWorkspace'>) => this.createWorkspace(c, i)
      },
      'org.listWorkspaces': {
        run: (c, i: ICommandInput<'org.listWorkspaces'>) => this.listWorkspaces(c, i)
      },
      'org.grant': { run: (c, i: ICommandInput<'org.grant'>) => this.grant(c, i) },
      'org.revoke': { run: (c, i: ICommandInput<'org.revoke'>) => this.revoke(c, i) },
      'org.updateWorkspace': {
        run: (c, i: ICommandInput<'org.updateWorkspace'>) => this.updateWorkspace(c, i)
      },
      'org.deleteWorkspace': {
        run: (c, i: ICommandInput<'org.deleteWorkspace'>) => this.deleteWorkspace(c, i),
        queue: (kv, _p, scope) =>
          workspaceQueueKeys(kv, scope.tenant as string, scope.workspace as string)
      },
      'org.workspaceContents': { run: (c) => this.workspaceContents(c) },
      'org.listDeletedWorkspaces': { run: (c) => this.listDeletedWorkspaces(c) },
      'org.restoreWorkspace': {
        run: (c, i: ICommandInput<'org.restoreWorkspace'>) => this.restoreWorkspace(c, i),
        queue: (kv, _p, scope, i) => workspaceQueueKeys(kv, scope.tenant as string, String(i.id))
      }
    }
  }

  /** Accept queue key: the invite's tenant, looked up outside the queue. */
  async #inviteKeys(kv: ICatalogKv, input: Readonly<Record<string, unknown>>): Promise<string[]> {
    /** Lookup. */
    const lookup =
      typeof input.token === 'string'
        ? await this.#services.invites.lookup(kv, input.token)
        : undefined
    return [lookup === undefined ? 'id/link-invalid' : StoreKey.tenant.scope(lookup.tenant)]
  }

  /** `org.createTenant`: a new team tenant owned by the caller. */
  async createTenant(
    context: ICommandContext,
    input: ICommandInput<'org.createTenant'>
  ): Promise<ICommandOutcome> {
    /** Id. */
    const id = await freshPrincipalId(context.tx)
    await writeOrg(context.tx, {
      id,
      kind: 'org',
      name: input.name,
      createdBy: context.principal.id,
      createdAt: context.now(),
      version: 1
    })
    await writeMembership(context.tx, id, context.principal.id, TenantRole.owner, context.now())
    if (this.#services.config.dev && input.name === 'Demo') {
      await context.tx.put(StoreKey.identity.demoTenant, { tenantId: id, workspaces: [] })
    }
    /** Tenant. */
    const tenant = (await resolveTenant(context.tx, id)) as NonNullable<
      Awaited<ReturnType<typeof resolveTenant>>
    >
    return { output: { tenant: tenantSummary(tenant, TenantRole.owner) }, audit: { tenant: id } }
  }

  /**
   * Accepts a usable invite for a user inside the caller's transaction and writes the invite
   * tenant's audit record; returns the tenant summary. Shared by sign-up and `org.acceptInvite`.
   */
  async acceptFor(
    context: ICommandContext,
    invite: IInviteRecord,
    user: string,
    actor?: string
  ): Promise<ReturnType<typeof tenantSummary>> {
    /** Result. */
    const result = await this.#services.invites.accept(context.tx, invite, user, ms(context.now()))
    /** Tenant. */
    const tenant = (await resolveTenant(context.tx, invite.tenant)) as NonNullable<
      Awaited<ReturnType<typeof resolveTenant>>
    >
    await this.#services.audit.append(
      context.tx,
      { tenant: invite.tenant },
      {
        at: context.now(),
        principal: user,
        actor: actor ?? context.principal.actor,
        authorKind: 'human',
        command: 'org.acceptInvite',
        action: 'command',
        targets: [{ module: invite.id }],
        outcome: 'ok'
      }
    )
    return tenantSummary(tenant, result.role)
  }

  /** `org.acceptInvite`: an existing account accepts with its own email. */
  async acceptInvite(
    context: ICommandContext,
    input: ICommandInput<'org.acceptInvite'>
  ): Promise<ICommandOutcome> {
    /** Invite. */
    const invite = await this.#services.invites.usableByToken(
      context.tx,
      input.token,
      ms(context.now())
    )
    /** User. */
    const user = (await readUser(context.tx, context.principal.id)) as IUserRecord
    if (user.emailKey !== invite.emailKey)
      throw new CatalogFailure(Code.inviteEmailMismatch, { audit: { tenant: invite.tenant } })
    /** Result. */
    const result = await this.#services.invites.accept(
      context.tx,
      invite,
      user.id,
      ms(context.now())
    )
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, invite.tenant)
    return {
      output: {
        tenant: { id: invite.tenant, name: tenant?.name ?? '' },
        role: result.role,
        grants: result.grants,
        skipped: result.skipped
      },
      audit: { tenant: invite.tenant },
      targets: [{ module: invite.id }]
    }
  }

  /**
   * Removes a principal from a team tenant in the caller's transaction: membership, reverse key,
   * owner index, grants, the tenant's editor sessions and personal tokens (agents: their tokens).
   */
  async #removeFromTenant(
    tx: ICatalogKv,
    tenant: string,
    principal: string,
    kind: 'user' | 'agent'
  ): Promise<void> {
    await removeGrantsOf(tx, tenant, kind, principal)
    if (kind === 'agent') {
      await removeAgentTokens(tx, tenant, principal)
      return
    }
    await deleteMembership(tx, tenant, principal)
    await this.#services.sessions.revokeTenant(tx, tenant, principal)
    await removePersonalTokensOf(tx, principal, tenant)
    /** User. */
    const user = await readUser(tx, principal)
    if (user?.defaultTenant === tenant) {
      /** User without the default. */
      const { defaultTenant: _gone, ...rest } = user
      await tx.put(StoreKey.identity.principal('user', user.id), {
        ...rest,
        version: user.version + 1
      })
    }
  }

  /** `org.leaveTenant`: the caller leaves (never its shadow tenant, never the last owner). */
  async leaveTenant(context: ICommandContext): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, tenantOf(context))
    if (tenant === undefined || tenant.personal) throw new CatalogFailure(Code.tenantPersonal)
    /** Role. */
    const role = await tenantRoleOf(context.tx, tenant.id, context.principal.id)
    if (
      role === TenantRole.owner &&
      !(await hasOtherOwner(context.tx, tenant.id, context.principal.id))
    )
      throw new CatalogFailure(Code.lastOwner)
    await this.#removeFromTenant(context.tx, tenant.id, context.principal.id, 'user')
    return { output: { ok: true } }
  }

  /**
   * `org.deleteTenant`: an owner deletes a team tenant after typing its name. Refused for personal
   * tenants (also promoted ones, whose id is a user's) and while any project is not deleted.
   * Projects waiting for purge are purged now; every member loses access; agents, invitations,
   * bytes and all tenant keys go. The tenant's audit trail goes with it, so nothing is audited.
   */
  async deleteTenant(
    context: ICommandContext,
    input: ICommandInput<'org.deleteTenant'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, tenantOf(context))
    if (
      tenant === undefined ||
      tenant.personal ||
      (await readUser(context.tx, tenant.id)) !== undefined
    )
      throw new CatalogFailure(Code.tenantPersonal)
    if (input.confirm !== tenant.name)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'confirm', message: IdentityText.tenantConfirmMismatch }] }
      })
    /** Projects, live or waiting for purge. */
    const projects = await tenantProjects(context.tx, tenant.id)
    /** Live project count. */
    const live = liveCount(projects)
    if (live > 0) throw new CatalogFailure(Code.tenantNotEmpty, { extra: { projects: live } })
    await purgeDeletedProjects(context.tx, projects)
    for (const entry of await context.tx.scan(StoreKey.tenant.memberPrefix(tenant.id)))
      await this.#removeFromTenant(
        context.tx,
        tenant.id,
        decodeURIComponent(entry.key.slice(StoreKey.tenant.memberPrefix(tenant.id).length)),
        'user'
      )
    await removeTenantData(context.tx, tenant.id)
    return { output: { ok: true }, audit: null }
  }

  /** Promotes a shadow tenant when the caller acts on it; returns the team record name. */
  async #promoteIfShadow(context: ICommandContext, name?: string): Promise<void> {
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, tenantOf(context))
    if (tenant === undefined || !tenant.personal) return
    await promoteTenant(context.tx, tenant.user, name ?? tenant.name, context.now())
  }

  /** `org.renameTenant`: renames (promoting a shadow tenant first). */
  async renameTenant(
    context: ICommandContext,
    input: ICommandInput<'org.renameTenant'>
  ): Promise<ICommandOutcome> {
    /** Tenant id. */
    const id = tenantOf(context)
    /** Tenant before. */
    const before = await resolveTenant(context.tx, id)
    if (before?.personal === true)
      await promoteTenant(context.tx, before.user, input.name, context.now())
    else if (before !== undefined)
      await writeOrg(context.tx, {
        ...before.org,
        name: input.name,
        version: before.org.version + 1
      })
    /** Tenant after. */
    const after = (await resolveTenant(context.tx, id)) as NonNullable<
      Awaited<ReturnType<typeof resolveTenant>>
    >
    return {
      output: {
        tenant: tenantSummary(
          after,
          (await tenantRoleOf(context.tx, id, context.principal.id)) ?? TenantRole.owner
        )
      }
    }
  }

  /** Checks one invite's pre-grants: scopes exist and the inviter holds admin there. */
  async #grantsRefusal(
    context: ICommandContext,
    grants: readonly { scope: IScopeShape }[]
  ): Promise<boolean> {
    for (const grant of grants) {
      if (!(await this.#services.invites.scopeExists(context.tx, tenantOf(context), grant.scope)))
        return true
      /** Inviter access. */
      const access = await this.#services.checker.effectiveAccess(
        context.tx,
        context.principal,
        tenantOf(context),
        grant.scope.workspace,
        grant.scope.project
      )
      if (access === undefined || !access.has(GrantAccess.admin)) return true
    }
    return false
  }

  /** `org.invite`: 1–50 invites, firstError; promotes a shadow tenant first; mails after commit. */
  async invite(
    context: ICommandContext,
    input: ICommandInput<'org.invite'>
  ): Promise<ICommandOutcome> {
    this.#services.requireMailer()
    await this.#promoteIfShadow(context)
    /** Now. */
    const now = ms(context.now())
    /** Issues by index. */
    const issues: { path: string; code: string }[] = []
    /** Checked entries. */
    const entries: {
      email: string
      emailKey: string
      role: 'admin' | 'member'
      grants: IInviteRecord['grants']
    }[] = []
    /** Normalized email keys seen in this batch, to prevent duplicate pending invites. */
    const seenEmails = new Set<string>()
    for (const [index, entry] of input.invites.entries()) {
      /** Normalized email. */
      const email = normalizeEmail(entry.email, `invites.${index}.email`)
      /** Key. */
      const emailKey = emailKeyOf(email)
      /** Existing user of the email. */
      const user = await context.tx.json<string>(StoreKey.identity.email(emailKey))
      /** Grants. */
      const grants = entry.grants ?? []
      /** Refusal. */
      const refusal = seenEmails.has(emailKey)
        ? Code.invitePending
        : (await this.#grantsRefusal(context, grants))
          ? Code.grantInvalid
          : await this.#services.invites.entryRefusal(
              context.tx,
              tenantOf(context),
              emailKey,
              user,
              now
            )
      seenEmails.add(emailKey)
      if (refusal !== undefined) issues.push({ path: `invites.${index}`, code: refusal })
      entries.push({ email, emailKey, role: entry.role, grants })
    }
    if (issues.length > 0)
      throw new CatalogFailure((issues[0] as { code: 'GRANT_INVALID' }).code, { extra: { issues } })
    /** Tenant name for the mails. */
    const tenant = await resolveTenant(context.tx, tenantOf(context))
    /** Summaries. */
    const summaries: ReturnType<typeof inviteSummary>[] = []
    /** Mails. */
    const mails = []
    for (const entry of entries) {
      /** Created invite. */
      const created = await this.#services.invites.create(
        context.tx,
        tenantOf(context),
        entry,
        context.principal.id,
        now,
        this.#services.config.inviteTtlMs
      )
      summaries.push(inviteSummary(created.record, now))
      mails.push(
        this.#inviteMail(
          entry.email,
          created.token,
          tenant?.name ?? '',
          context.principal.actor,
          tenantOf(context)
        )
      )
    }
    return {
      output: { invites: summaries },
      afterCommit: mails,
      targets: summaries.map((summary) => ({ module: summary.id }))
    }
  }

  /** Mail task of one invite link. */
  #inviteMail(
    to: string,
    token: string,
    tenantName: string,
    inviter: string,
    tenant: string
  ): ReturnType<IdentityServices['mail']> {
    /** Link. */
    const link = IdentityText.inviteLink(this.#services.config.origins.console, token)
    return this.#services.mail(
      {
        to,
        kind: MailKind.invite,
        subject: IdentityText.inviteSubject(tenantName),
        text: IdentityText.inviteBody(inviter, tenantName, link),
        link
      },
      tenant
    )
  }

  /** `org.resendInvite`: new link and expiry; the old link stops working. */
  async resendInvite(
    context: ICommandContext,
    input: ICommandInput<'org.resendInvite'>
  ): Promise<ICommandOutcome> {
    this.#services.requireMailer()
    /** Now. */
    const now = ms(context.now())
    /** Record. */
    const record = await this.#services.invites.byId(context.tx, tenantOf(context), input.invite)
    /** Resent. */
    const resent = await this.#services.invites.resend(
      context.tx,
      record,
      now,
      this.#services.config.inviteTtlMs
    )
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, tenantOf(context))
    return {
      output: { invite: inviteSummary(resent.record, now) },
      afterCommit: [
        this.#inviteMail(
          record.email,
          resent.token,
          tenant?.name ?? '',
          context.principal.actor,
          tenantOf(context)
        )
      ],
      targets: [{ module: record.id }]
    }
  }

  /** `org.revokeInvite`. */
  async revokeInvite(
    context: ICommandContext,
    input: ICommandInput<'org.revokeInvite'>
  ): Promise<ICommandOutcome> {
    /** Now. */
    const now = ms(context.now())
    /** Revoked record. */
    const revoked = await this.#services.invites.revoke(
      context.tx,
      await this.#services.invites.byId(context.tx, tenantOf(context), input.invite),
      now
    )
    return { output: { invite: inviteSummary(revoked, now) }, targets: [{ module: revoked.id }] }
  }

  /** `org.listInvites`: the tenant's invites in key order, without tokens or hashes. */
  async listInvites(
    context: ICommandContext,
    input: ICommandInput<'org.listInvites'>
  ): Promise<ICommandOutcome> {
    /** Now. */
    const now = ms(context.now())
    /** Prefix. */
    const prefix = StoreKey.tenant.invitePrefix(tenantOf(context))
    /** Limit. */
    const limit = input.limit ?? 50
    /** Batch size per KV scan (at least `limit + 1`). */
    const batch = Math.max(limit + 1, 16)
    /** Matching invite records accumulated up to `limit + 1` for exact lookahead. */
    const matched: IInviteRecord[] = []
    /** Last scanned key cursor for advancing across non-matching statuses. */
    let after = input.cursor === undefined ? undefined : prefix + encodeURIComponent(input.cursor)
    while (matched.length <= limit) {
      /** Raw invite entries from the current scan batch. */
      const entries = await context.tx.scan<IInviteRecord>(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: batch
      })
      if (entries.length === 0) break
      for (const entry of entries) {
        if (input.status !== undefined && entry.value.status !== input.status) continue
        matched.push(entry.value)
        if (matched.length > limit) break
      }
      if (entries.length < batch) break
      after = entries.at(-1)?.key
    }
    /** True when another matching invite follows this page. */
    const hasMore = matched.length > limit
    /** Invites belonging to this page. */
    const pageRecords = hasMore ? matched.slice(0, limit) : matched
    /** Rows. */
    const items = pageRecords.map((record) => inviteSummary(record, now))
    return {
      output:
        hasMore && pageRecords.length > 0
          ? { items, next: (pageRecords.at(-1) as IInviteRecord).id }
          : { items }
    }
  }

  /** `org.members`: tenant members (emails for admins) or the holders of grants on a scope. */
  async members(
    context: ICommandContext,
    input: ICommandInput<'org.members'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Whether emails are shown (requires unnarrowed tenant-admin read permission). */
    const showEmail = (
      await this.#services.checker.check(
        context.tx,
        context.principal,
        { kind: 'tenant', role: TenantRole.admin },
        { level: 'tenant', tenant, command: context.scope.command },
        {}
      )
    ).ok
    const demoPrivacy = await checkDemoPrivacyScope(context.tx, tenant, context.principal.id)
    if (input.scope !== undefined) {
      return this.#scopeMembers(context, input.scope, showEmail, demoPrivacy)
    }
    /** Rows. */
    const items: Record<string, unknown>[] = []
    /** Tenant info. */
    const info = await resolveTenant(context.tx, tenant)
    if (info?.personal === true)
      items.push({
        principal: info.user.id,
        kind: 'user',
        displayName: info.user.displayName,
        role: TenantRole.owner,
        ...(showEmail ? { email: info.user.email } : {})
      })
    /** Prefix. */
    const prefix = StoreKey.tenant.memberPrefix(tenant)
    for (const entry of await context.tx.scan<IMembership>(prefix)) {
      if (demoPrivacy.isDemoRestricted && entry.value.role !== TenantRole.owner) continue
      /** User. */
      const user = await readUser(context.tx, decodeURIComponent(entry.key.slice(prefix.length)))
      if (user !== undefined)
        items.push({
          principal: user.id,
          kind: 'user',
          displayName: user.displayName,
          role: entry.value.role,
          ...(showEmail ? { email: user.email } : {})
        })
    }
    return { output: { items } }
  }

  /** Grant holders of one scope (requires read of that scope). */
  async #scopeMembers(
    context: ICommandContext,
    scope: IScopeShape,
    showEmail: boolean,
    demoPrivacy: { readonly isDemoRestricted: boolean; readonly ownerIds: ReadonlySet<string> }
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Read check. */
    const visible = await this.#services.checker.check(
      context.tx,
      context.principal,
      scope.project === undefined
        ? { kind: 'workspace', access: 'read' }
        : { kind: 'project', access: 'read' },
      { level: 'workspace', tenant, workspace: scope.workspace },
      scope.project === undefined ? {} : { project: scope.project }
    )
    if (!visible.ok) throw new CatalogFailure(visible.code)
    /** Rows. */
    const items: Record<string, unknown>[] = []
    for (const holder of await holdersOf(context.tx, tenant, scope)) {
      if (demoPrivacy.isDemoRestricted && !demoPrivacy.ownerIds.has(holder.principal)) continue
      /** Direct O(1) lookup of the holder's grant on `scope`. */
      const grant = await readGrant(context.tx, tenant, holder.kind, holder.principal, scope)
      /** Display name. */
      const user = holder.kind === 'user' ? await readUser(context.tx, holder.principal) : undefined
      /** Agent. */
      const agent =
        holder.kind === 'agent' ? await readAgent(context.tx, holder.principal) : undefined
      items.push({
        principal: holder.principal,
        kind: holder.kind,
        displayName: user?.displayName ?? agent?.title ?? '',
        ...(showEmail && user !== undefined ? { email: user.email } : {}),
        access: grant?.access ?? []
      })
    }
    return { output: { items } }
  }

  /** `org.setMemberRole`: owners set any role; admins switch between admin and member only. */
  async setMemberRole(
    context: ICommandContext,
    input: ICommandInput<'org.setMemberRole'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Caller role. */
    const caller = (await tenantRoleOf(context.tx, tenant, context.principal.id)) as TenantRole
    /** Target membership. */
    const target = await context.tx.json<IMembership>(
      StoreKey.tenant.member(tenant, input.principal)
    )
    if (target === undefined) throw new CatalogFailure(Code.memberNotFound)
    if (
      caller !== TenantRole.owner &&
      (input.role === TenantRole.owner || target.role === TenantRole.owner)
    )
      throw new CatalogFailure(Code.roleInvalid)
    if (
      target.role === TenantRole.owner &&
      input.role !== TenantRole.owner &&
      !(await hasOtherOwner(context.tx, tenant, input.principal))
    )
      throw new CatalogFailure(Code.lastOwner)
    await writeMembership(context.tx, tenant, input.principal, input.role, context.now())
    return {
      output: { membership: { principal: input.principal, tenant, role: input.role } },
      targets: [{ address: input.principal }]
    }
  }

  /** `org.removeMember`: never oneself (use `org.leaveTenant`); admins cannot remove owners. */
  async removeMember(
    context: ICommandContext,
    input: ICommandInput<'org.removeMember'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    if (input.principal === context.principal.id)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'principal', message: IdentityText.memberNotFound }] }
      })
    /** Kind of the target. */
    const kind = await holderKindIn(context.tx, tenant, input.principal)
    if (kind === undefined) throw new CatalogFailure(Code.memberNotFound)
    if (kind === 'user') {
      /** Tenant info (personal tenants have only the owner and no removable user members). */
      const tenantInfo = await resolveTenant(context.tx, tenant)
      if (tenantInfo?.personal === true) throw new CatalogFailure(Code.memberNotFound)
      /** Roles. */
      const target = (await tenantRoleOf(context.tx, tenant, input.principal)) as TenantRole
      /** Caller role. */
      const caller = (await tenantRoleOf(context.tx, tenant, context.principal.id)) as TenantRole
      if (target === TenantRole.owner && caller !== TenantRole.owner)
        throw new CatalogFailure(Code.authForbidden)
      if (
        target === TenantRole.owner &&
        !(await hasOtherOwner(context.tx, tenant, input.principal))
      )
        throw new CatalogFailure(Code.lastOwner)
    }
    await this.#removeFromTenant(context.tx, tenant, input.principal, kind)
    return { output: { removed: true }, targets: [{ address: input.principal }] }
  }

  /** `org.createPrincipal`: a new agent of the tenant (server-generated id). */
  async createPrincipal(
    context: ICommandContext,
    input: ICommandInput<'org.createPrincipal'>
  ): Promise<ICommandOutcome> {
    /** Id. */
    const id = await freshPrincipalId(context.tx)
    await writeAgent(context.tx, {
      id,
      kind: 'agent',
      tenant: tenantOf(context),
      title: input.title,
      createdBy: context.principal.id,
      createdAt: context.now(),
      version: 1
    })
    return {
      output: { principal: { id, kind: 'agent', title: input.title } },
      targets: [{ address: id }]
    }
  }

  /** `org.issueToken`: an agent token, optionally narrowed to a granted scope. */
  async issueToken(
    context: ICommandContext,
    input: ICommandInput<'org.issueToken'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Agent. */
    const agent = await readAgent(context.tx, input.principal)
    if (agent === undefined || agent.tenant !== tenant)
      throw new CatalogFailure(Code.principalKindInvalid)
    if (input.scope !== undefined) {
      /** The agent's grants. */
      const grants = await grantsOf(context.tx, tenant, 'agent', agent.id)
      /** Whether the scope lies inside a grant. */
      const covered = grants.some(
        (grant) =>
          grant.scope.workspace === input.scope?.workspace &&
          (grant.scope.project === undefined || grant.scope.project === input.scope.project)
      )
      if (!covered) throw new CatalogFailure(Code.grantInvalid)
    }
    /** Lifetime. */
    const lifetimeMs = input.expiresInDays * 86400000
    /** Token id. */
    const tokenId = await freshPrincipalId(context.tx)
    /** Issued token. */
    const issued = await issueAgentToken(context.tx, {
      id: tokenId,
      agent: agent.id,
      tenant,
      label: input.label,
      ...(input.scope === undefined ? {} : { scope: input.scope }),
      createdAt: context.now(),
      expiresAt: new Date(ms(context.now()) + lifetimeMs).toISOString()
    })
    return {
      output: { tokenId, token: issued.token, expiresInSeconds: lifetimeMs / 1000 },
      targets: [{ address: agent.id }]
    }
  }

  /** `org.createWorkspace`: record plus the creator's workspace admin grant, one transaction. */
  async createWorkspace(
    context: ICommandContext,
    input: ICommandInput<'org.createWorkspace'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    if (!isPlatformId(input.id))
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'id', message: IdentityText.workspaceIdInvalid }] }
      })
    /** Checked monorepo settings, when the workspace is a monorepo root. */
    const monorepo = input.monorepo === undefined ? undefined : readMonorepo(input.monorepo)
    if ((await this.#services.workspaces.get(context.tx, tenant, input.id)) !== undefined)
      throw new CatalogFailure(Code.workspaceExists)
    if ((await this.#services.workspaces.deleted(context.tx, tenant, input.id)) !== undefined)
      throw new CatalogFailure(Code.workspaceDeleted)
    /** Dev-mode read-only guard: non-admin members of the Demo tenant cannot create workspaces. */
    const demo = this.#services.config.dev
      ? await context.tx.json<{
          readonly tenantId: string
          readonly workspaces: readonly string[]
        }>(StoreKey.identity.demoTenant)
      : undefined
    if (demo !== undefined && demo.tenantId === tenant) {
      const callerRole = await tenantRoleOf(context.tx, tenant, context.principal.id)
      if (callerRole === TenantRole.member) throw new CatalogFailure(Code.authForbidden)
    }
    /** Record. */
    const record: IWorkspaceRecord = {
      id: input.id,
      title: input.title,
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(monorepo === undefined ? {} : { monorepo }),
      createdBy: context.principal.id,
      createdAt: context.now(),
      updatedAt: context.now(),
      version: 1
    }
    await this.#services.workspaces.put(context.tx, tenant, record)
    if (demo !== undefined && demo.tenantId === tenant && !demo.workspaces.includes(input.id)) {
      await context.tx.put(StoreKey.identity.demoTenant, {
        tenantId: demo.tenantId,
        workspaces: [...demo.workspaces, input.id]
      })
      await backfillDemoReadAccess(
        context.tx,
        demo.tenantId,
        input.id,
        context.principal.id,
        context.now()
      )
    }
    await addGrant(
      context.tx,
      tenant,
      'user',
      context.principal.id,
      { workspace: input.id },
      [GrantAccess.admin],
      context.principal.id,
      context.now()
    )
    return {
      output: { workspace: workspaceSummary(record, { read: true, write: true, admin: true }) },
      targets: [{ module: input.id }]
    }
  }

  /** `org.listWorkspaces`: visible workspaces with `can`, in key order. */
  async listWorkspaces(
    context: ICommandContext,
    input: ICommandInput<'org.listWorkspaces'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Visible ids. */
    const visible = await this.#services.checker.visibleWorkspaces(
      context.tx,
      context.principal,
      tenant
    )
    /** Start strictly after the cursor in store key order, even if the cursor item was deleted. */
    let start = 0
    if (input.cursor !== undefined) {
      /** Encoded cursor key matching store key ordering. */
      const cursorKey = encodeURIComponent(input.cursor)
      while (start < visible.length && encodeURIComponent(visible[start] as string) <= cursorKey)
        start += 1
    }
    /** Limit. */
    const limit = input.limit ?? 50
    /** Rows. */
    const items: Record<string, unknown>[] = []
    for (const id of visible.slice(start, start + limit)) {
      /** Record. */
      const record = await this.#services.workspaces.get(context.tx, tenant, id)
      if (record !== undefined)
        items.push(
          workspaceSummary(
            record,
            await this.#services.checker.workspaceCan(context.tx, context.principal, tenant, id)
          )
        )
    }
    return {
      output:
        start + limit < visible.length ? { items, next: visible[start + limit - 1] } : { items }
    }
  }

  /** Access of the caller on a grant scope. */
  async #callerAccess(context: ICommandContext, scope: IScopeShape): Promise<Set<GrantAccess>> {
    return (
      (await this.#services.checker.effectiveAccess(
        context.tx,
        context.principal,
        tenantOf(context),
        scope.workspace,
        scope.project
      )) ?? new Set<GrantAccess>()
    )
  }

  /** Grant scope of an input inside the route workspace. */
  #grantScope(context: ICommandContext, scope: IScopeShape): IScopeShape {
    if (scope.workspace !== context.scope.workspace) throw new CatalogFailure(Code.scopeNotFound)
    return scope
  }

  /** `org.grant`: within the caller's own access; scopes must exist and fit the access value. */
  async grant(
    context: ICommandContext,
    input: ICommandInput<'org.grant'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Scope. */
    const scope = this.#grantScope(context, input.scope)
    /** Holder kind. */
    const kind = await holderKindIn(context.tx, tenant, input.principal)
    if (kind === undefined) throw new CatalogFailure(Code.memberNotFound)
    if (
      !accessFitsScope(input.access, scope) ||
      !(await this.#services.invites.scopeExists(context.tx, tenant, scope))
    )
      throw new CatalogFailure(Code.grantInvalid)
    if (!(await this.#callerAccess(context, scope)).has(input.access))
      throw new CatalogFailure(Code.grantInvalid)
    await addGrant(
      context.tx,
      tenant,
      kind,
      input.principal,
      scope,
      [input.access],
      context.principal.id,
      context.now()
    )
    return {
      output: { grant: { principal: input.principal, scope, access: input.access } },
      targets: [{ address: input.principal }]
    }
  }

  /** `org.revoke`: removes one access value; `{ removed: false }` when absent. */
  async revoke(
    context: ICommandContext,
    input: ICommandInput<'org.revoke'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Scope. */
    const scope = this.#grantScope(context, input.scope)
    /** Holder kind. */
    const kind = await holderKindIn(context.tx, tenant, input.principal)
    if (kind === undefined) throw new CatalogFailure(Code.memberNotFound)
    /** Removed. */
    const removed = await removeGrantAccess(
      context.tx,
      tenant,
      kind,
      input.principal,
      scope,
      input.access
    )
    return { output: { removed }, targets: [{ address: input.principal }] }
  }

  /**
   * `org.deleteWorkspace`: a workspace admin deletes the workspace after typing its id. Refused
   * while any project is not deleted. The workspace is hidden now and purged after 30 days unless
   * restored. Audited on the tenant, whose log outlives the workspace.
   */
  async deleteWorkspace(
    context: ICommandContext,
    input: ICommandInput<'org.deleteWorkspace'>
  ): Promise<ICommandOutcome> {
    /** Scope. */
    const scope = context.scope as ICommandScope & { tenant: string; workspace: string }
    if (input.confirm !== scope.workspace)
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'confirm', message: IdentityText.workspaceConfirmMismatch }] }
      })
    /** Projects, live or waiting for purge. */
    const projects = await workspaceProjects(context.tx, scope.tenant, scope.workspace)
    /** Live project count. */
    const live = liveCount(projects)
    if (live > 0) throw new CatalogFailure(Code.workspaceNotEmpty, { extra: { projects: live } })
    /** Record. */
    const record = (await this.#services.workspaces.get(
      context.tx,
      scope.tenant,
      scope.workspace
    )) as IWorkspaceRecord
    await trashWorkspace(context.tx, scope.tenant, record, context.principal.id, context.now())
    return {
      output: { ok: true },
      targets: [{ module: scope.workspace }],
      audit: { tenant: scope.tenant }
    }
  }

  /** `org.workspaceContents`: what deleting the workspace would take along. */
  async workspaceContents(context: ICommandContext): Promise<ICommandOutcome> {
    /** Scope. */
    const scope = context.scope as ICommandScope & { tenant: string; workspace: string }
    return { output: await workspaceContents(context.tx, scope.tenant, scope.workspace) }
  }

  /** Whether the caller holds admin access to a workspace, deleted or not. */
  async #adminOf(context: ICommandContext, workspace: string): Promise<boolean> {
    return (
      await this.#services.checker.workspaceCan(
        context.tx,
        context.principal,
        tenantOf(context),
        workspace
      )
    ).admin
  }

  /** `org.listDeletedWorkspaces`: deleted workspaces the caller may restore, in key order. */
  async listDeletedWorkspaces(context: ICommandContext): Promise<ICommandOutcome> {
    /** Rows. */
    const items: Record<string, unknown>[] = []
    for (const record of await deletedWorkspaces(context.tx, tenantOf(context)))
      if (await this.#adminOf(context, record.id))
        items.push({
          id: record.id,
          title: record.title,
          purgeInSeconds: secondsUntil(record.purgeAt, context.now())
        })
    return { output: { items } }
  }

  /**
   * `org.restoreWorkspace`: brings a deleted workspace back with its access, tokens and contents.
   * An id the caller may not restore answers as one that does not exist.
   */
  async restoreWorkspace(
    context: ICommandContext,
    input: ICommandInput<'org.restoreWorkspace'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = tenantOf(context)
    /** Deleted record. */
    const deleted = await this.#services.workspaces.deleted(context.tx, tenant, input.id)
    if (deleted === undefined || !(await this.#adminOf(context, input.id)))
      throw new CatalogFailure(Code.scopeNotFound)
    /** Restored record. */
    const record = await restoreWorkspace(context.tx, tenant, deleted, context.now())
    return {
      output: { workspace: workspaceSummary(record, { read: true, write: true, admin: true }) },
      targets: [{ module: record.id }]
    }
  }

  /** `org.updateWorkspace`: title and description only. */
  async updateWorkspace(
    context: ICommandContext,
    input: ICommandInput<'org.updateWorkspace'>
  ): Promise<ICommandOutcome> {
    /** Scope. */
    const scope = context.scope as ICommandScope & { tenant: string; workspace: string }
    /** Record. */
    const record = (await this.#services.workspaces.get(
      context.tx,
      scope.tenant,
      scope.workspace
    )) as IWorkspaceRecord
    /** Updated. */
    const next: IWorkspaceRecord = {
      ...record,
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      updatedAt: context.now(),
      version: record.version + 1
    }
    await this.#services.workspaces.put(context.tx, scope.tenant, next)
    return {
      output: { workspace: workspaceSummary(next, { read: true, write: true, admin: true }) },
      targets: [{ module: scope.workspace }]
    }
  }
}
