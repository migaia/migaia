import { hashBytes } from '@migaia/part-contract'
import {
  GrantAccess,
  MailKind,
  SessionApp,
  TenantRole,
  type ICommandInput
} from '@migaia/part-contract/commands'
import { AssetType, sniffAsset } from '../assets.ts'
import type { IByteContext, IByteHandlers } from '../command-http.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { defaultTenantOf, tenantsOf, userView } from '../identity/accounts.ts'
import { publicIdOf, randomSecret, sha256Hex } from '../identity/crypto.ts'
import { emailKeyOf, normalizeEmail } from '../identity/email.ts'
import { registerExpiry, unregisterExpiry } from '../identity/expiry.ts'
import { hashPassword, needsRehash, verifyPassword } from '../identity/password.ts'
import {
  personalTokenById,
  issuePersonalToken,
  removePersonalTokensOf,
  revokePersonalToken
} from '../identity/personal-tokens.ts'
import { addGrant } from '../identity/grants.ts'
import { freshPrincipalId, readUser, writeUser } from '../identity/principals.ts'
import type { IdentityServices } from '../identity/services.ts'
import { promoteTenant, resolveTenant, tenantRoleOf, writeMembership } from '../identity/tenants.ts'
import type {
  IPersonalTokenRecord,
  IResetRecord,
  IResolvedPrincipal,
  ISessionRecord,
  IUserRecord
} from '../identity/types.ts'
import type { ICatalogKv } from '../store.ts'
import { ByteHeader, IdentityText, StoreKey, WRITE_LIMIT_PER_MINUTE } from '../text.ts'
import type { WriteLimiter } from '../tokens.ts'
import type {
  ICommandContext,
  ICommandHandlers,
  ICommandOutcome,
  ICommandScope
} from './context.ts'
import type { OrgCommands } from './org.ts'

/** Most avatar bytes accepted. */
const AVATAR_MAX_BYTES = 1024 * 1024

/** Accepted avatar types. */
const AVATAR_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp'])

/** Stored email change request. */
type IEmailChangeRecord = {
  readonly user: string
  readonly newEmail: string
  readonly newEmailKey: string
  readonly expiresAt: string
}

/** Milliseconds of an ISO time. */
function ms(iso: string): number {
  return Date.parse(iso)
}

/** Email queue key of a raw email input (normalization errors surface as input errors). */
function emailQueueKey(raw: unknown): string {
  return StoreKey.identity.email(emailKeyOf(normalizeEmail(typeof raw === 'string' ? raw : '')))
}

/** Signed-in user of a context (requirement `user` guarantees it). */
function userIdOf(context: ICommandContext): string {
  return context.principal.id
}

/**
 * Account, session, password and personal-token commands (`auth.*`) plus `org.bootstrap` and the
 * avatar byte routes. Each handler is a method; `table()` exposes them as forwarding arrows.
 */
export class AccountCommands {
  /** Shared identity services. */
  readonly #services: IdentityServices
  /** Organisation commands (invite acceptance during sign-up). */
  readonly #org: OrgCommands

  /** Binds the handlers. */
  constructor(services: IdentityServices, org: OrgCommands) {
    this.#services = services
    this.#org = org
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'org.bootstrap': {
        run: (c, i: ICommandInput<'org.bootstrap'>) => this.bootstrap(c, i),
        queue: async () => ['id/bootstrap']
      },
      'auth.signup': {
        run: (c, i: ICommandInput<'auth.signup'>) => this.signup(c, i),
        queue: (kv, p, s, i) => this.#signupKeys(kv, i)
      },
      'auth.login': {
        run: (c, i: ICommandInput<'auth.login'>) => this.login(c, i),
        queue: async (kv, p, s, i) => [emailQueueKey(i.email)]
      },
      'auth.logout': { run: (c) => this.logout(c) },
      'auth.requestPasswordReset': {
        run: (c, i: ICommandInput<'auth.requestPasswordReset'>) => this.requestPasswordReset(c, i),
        queue: async (kv, p, s, i) => [emailQueueKey(i.email)]
      },
      'auth.resetPassword': {
        run: (c, i: ICommandInput<'auth.resetPassword'>) => this.resetPassword(c, i),
        queue: (kv, p, s, i) => this.#resetKeys(kv, i)
      },
      'auth.inviteInfo': { run: (c, i: ICommandInput<'auth.inviteInfo'>) => this.inviteInfo(c, i) },
      'auth.me': { run: (c) => this.me(c) },
      'auth.updateProfile': {
        run: (c, i: ICommandInput<'auth.updateProfile'>) => this.updateProfile(c, i)
      },
      'auth.requestEmailChange': {
        run: (c, i: ICommandInput<'auth.requestEmailChange'>) => this.requestEmailChange(c, i)
      },
      'auth.confirmEmailChange': {
        run: (c, i: ICommandInput<'auth.confirmEmailChange'>) => this.confirmEmailChange(c, i),
        queue: (kv, p, s, i) => this.#confirmKeys(kv, i)
      },
      'auth.changePassword': {
        run: (c, i: ICommandInput<'auth.changePassword'>) => this.changePassword(c, i)
      },
      'auth.listSessions': {
        run: (c, i: ICommandInput<'auth.listSessions'>) => this.listSessions(c, i)
      },
      'auth.revokeSession': {
        run: (c, i: ICommandInput<'auth.revokeSession'>) => this.revokeSession(c, i)
      },
      'auth.revokeOtherSessions': { run: (c) => this.revokeOtherSessions(c) },
      'auth.setDefaultTenant': {
        run: (c, i: ICommandInput<'auth.setDefaultTenant'>) => this.setDefaultTenant(c, i)
      },
      'auth.createPersonalToken': {
        run: (c, i: ICommandInput<'auth.createPersonalToken'>) => this.createPersonalToken(c, i)
      },
      'auth.listPersonalTokens': {
        run: (c, i: ICommandInput<'auth.listPersonalTokens'>) => this.listPersonalTokens(c, i)
      },
      'auth.revokePersonalToken': {
        run: (c, i: ICommandInput<'auth.revokePersonalToken'>) => this.revokePersonalToken(c, i)
      }
    }
  }

  /** Byte routes of avatars. */
  bytes(limiter: WriteLimiter): IByteHandlers {
    return {
      avatarUpload: (context) => this.avatarUpload(context, limiter),
      avatarRead: (context) => this.avatarRead(context)
    }
  }

  /** Sign-up queue keys: the email, and the invite's tenant when signing up through an invite. */
  async #signupKeys(kv: ICatalogKv, input: Readonly<Record<string, unknown>>): Promise<string[]> {
    /** Keys. */
    const keys = [emailQueueKey(input.email)]
    if (typeof input.inviteToken === 'string') {
      /** Lookup. */
      const lookup = await this.#services.invites.lookup(kv, input.inviteToken)
      if (lookup !== undefined) keys.push(StoreKey.tenant.scope(lookup.tenant))
    }
    return keys
  }

  /** Reset queue key: the current email of the token's user (outside the queue, re-read inside). */
  async #resetKeys(kv: ICatalogKv, input: Readonly<Record<string, unknown>>): Promise<string[]> {
    /** Reset record. */
    const reset =
      typeof input.token === 'string'
        ? await kv.json<IResetRecord>(StoreKey.identity.reset(sha256Hex(input.token)))
        : undefined
    /** User. */
    const user = reset === undefined ? undefined : await readUser(kv, reset.user)
    return [user === undefined ? 'id/link-invalid' : StoreKey.identity.email(user.emailKey)]
  }

  /** Confirm queue keys: the new email first, then the user. */
  async #confirmKeys(kv: ICatalogKv, input: Readonly<Record<string, unknown>>): Promise<string[]> {
    /** Change record. */
    const change =
      typeof input.token === 'string'
        ? await kv.json<IEmailChangeRecord>(StoreKey.identity.emailChange(sha256Hex(input.token)))
        : undefined
    if (change === undefined) return ['id/link-invalid']
    return [StoreKey.identity.email(change.newEmailKey), StoreKey.identity.user(change.user)]
  }

  /** Session fields of a new console session from the caller's forwarded facts. */
  #consoleSession(
    principal: IResolvedPrincipal,
    user: string
  ): Omit<ISessionRecord, 'createdAt' | 'expiresAt' | 'slidAt'> {
    return {
      user,
      app: SessionApp.console,
      origin: this.#services.config.origins.console,
      device: principal.device,
      source: principal.address
    }
  }

  /**
   * Creates a user account in the caller's transaction (no org record, no membership; the user owns
   * its shadow tenant). Throws `EMAIL_TAKEN` when the email exists.
   */
  async #createUser(
    tx: ICatalogKv,
    email: string,
    displayName: string,
    password: string,
    at: string
  ): Promise<IUserRecord> {
    /** Email key. */
    const emailKey = emailKeyOf(email)
    if ((await tx.json(StoreKey.identity.email(emailKey))) !== undefined)
      throw new CatalogFailure(Code.emailTaken)
    /** Record. */
    const user: IUserRecord = {
      id: await freshPrincipalId(tx),
      kind: 'user',
      email,
      emailKey,
      displayName,
      passwordHash: await hashPassword(password),
      createdAt: at,
      version: 1
    }
    await writeUser(tx, user)
    await tx.put(StoreKey.identity.email(emailKey), user.id)
    return user
  }

  /** `org.bootstrap`: the first user (and optionally its team tenant) on an empty service. */
  async bootstrap(
    context: ICommandContext,
    input: ICommandInput<'org.bootstrap'>
  ): Promise<ICommandOutcome> {
    if ((await context.tx.scan(StoreKey.identity.principalPrefix('user'), { limit: 1 })).length > 0)
      throw new CatalogFailure(Code.bootstrapRejected)
    /** Owner email. */
    const email = normalizeEmail(input.owner.email, 'owner.email')
    /** User. */
    const user = await this.#createUser(
      context.tx,
      email,
      input.owner.displayName,
      input.owner.password,
      context.now()
    )
    if (input.tenant !== undefined)
      await promoteTenant(context.tx, user, input.tenant.name, context.now())
    /** Tenant. */
    const tenant = (await resolveTenant(context.tx, user.id)) as NonNullable<
      Awaited<ReturnType<typeof resolveTenant>>
    >
    return {
      output: {
        user: userView(user),
        tenant: {
          id: tenant.id,
          name: tenant.name,
          role: 'owner',
          personal: tenant.personal,
          can: { admin: true }
        }
      },
      audit: { tenant: user.id }
    }
  }

  /** `auth.signup`: account, first session and, with an invite token, the invite's acceptance. */
  async signup(
    context: ICommandContext,
    input: ICommandInput<'auth.signup'>
  ): Promise<ICommandOutcome> {
    /** Email. */
    const email = normalizeEmail(input.email)
    /** Email key. */
    const emailKey = emailKeyOf(email)
    /** Now. */
    const now = ms(context.now())
    if (
      !this.#services.signupByEmail.admit(emailKey, now) ||
      !this.#services.signupBySource.admit(context.principal.address, now)
    )
      throw new CatalogFailure(Code.rateLimited)
    /** Invite, when signing up through one (checked before the account exists). */
    const invite =
      input.inviteToken === undefined
        ? undefined
        : await this.#services.invites.usableByToken(context.tx, input.inviteToken, now)
    if (invite !== undefined && invite.emailKey !== emailKey)
      throw new CatalogFailure(Code.inviteEmailMismatch)
    /** User. */
    const user = await this.#createUser(
      context.tx,
      email,
      input.displayName,
      input.password,
      context.now()
    )
    /** Session. */
    const session = await this.#services.sessions.issue(
      context.tx,
      this.#consoleSession(context.principal, user.id)
    )
    /** Tenant summary of an accepted invite. */
    const tenant =
      invite === undefined
        ? undefined
        : await this.#org.acceptFor(context, invite, user.id, user.displayName)
    if (this.#services.config.dev) {
      /** Registered dev-mode Demo tenant granted read-only to newly signed-up users. */
      const demo = await context.tx.json<{
        readonly tenantId: string
        readonly workspaces: readonly string[]
      }>(StoreKey.identity.demoTenant)
      if (demo !== undefined && demo.tenantId !== user.id) {
        await writeMembership(context.tx, demo.tenantId, user.id, TenantRole.member, context.now())
        for (const ws of demo.workspaces) {
          await addGrant(
            context.tx,
            demo.tenantId,
            'user',
            user.id,
            { workspace: ws },
            [GrantAccess.read],
            demo.tenantId,
            context.now()
          )
        }
      }
    }
    return {
      output: { user: userView(user), ...(tenant === undefined ? {} : { tenant }) },
      audit: { tenant: user.id },
      auditPrincipal: { id: user.id, actor: user.displayName },
      session: { set: session.id, maxAgeSeconds: session.maxAgeSeconds }
    }
  }

  /** `auth.login`: verify, count failures, rehash old parameters, issue a console session. */
  async login(
    context: ICommandContext,
    input: ICommandInput<'auth.login'>
  ): Promise<ICommandOutcome> {
    /** Email. */
    const email = normalizeEmail(input.email)
    /** Email key. */
    const emailKey = emailKeyOf(email)
    /** Now. */
    const now = ms(context.now())
    try {
      await this.#services.guard.assertUnlocked(context.tx, emailKey, now)
    } catch (error) {
      this.#services.log(IdentityText.loginLockedLog, { emailKey })
      throw error
    }
    /** User id of the email. */
    const userId = await context.tx.json<string>(StoreKey.identity.email(emailKey))
    /** User. */
    const user = userId === undefined ? undefined : await readUser(context.tx, userId)
    /** Whether the password matches (the dummy hash keeps timing alike). */
    const ok = await verifyPassword(
      input.password,
      user?.passwordHash ?? (await this.#services.dummy.get())
    )
    if (user === undefined || !ok) {
      await this.#services.guard.recordFailure(context.tx, emailKey, now)
      this.#services.log(IdentityText.loginFailed, { emailKey })
      throw new CatalogFailure(Code.credentialsInvalid, { keepWrites: true })
    }
    await this.#services.guard.clear(context.tx, emailKey)
    /** Current user record (rehashed when parameters changed). */
    const current = needsRehash(user.passwordHash)
      ? { ...user, passwordHash: await hashPassword(input.password), version: user.version + 1 }
      : user
    if (current !== user) await writeUser(context.tx, current)
    /** Session. */
    const session = await this.#services.sessions.issue(
      context.tx,
      this.#consoleSession(context.principal, user.id)
    )
    this.#services.log(IdentityText.loginOk, { emailKey })
    return {
      output: { user: userView(current) },
      audit: null,
      session: { set: session.id, maxAgeSeconds: session.maxAgeSeconds }
    }
  }

  /** `auth.logout`: deletes the current session (and a console session's editor sessions). */
  async logout(context: ICommandContext): Promise<ICommandOutcome> {
    if (context.principal.session !== undefined)
      await this.#services.sessions.delete(context.tx, context.principal.session.hash)
    this.#services.log(IdentityText.logout, {})
    return { output: { ok: true }, audit: null, session: { clear: true } }
  }

  /** `auth.requestPasswordReset`: always `{ ok: true }`; mails only existing emails, once a minute. */
  async requestPasswordReset(
    context: ICommandContext,
    input: ICommandInput<'auth.requestPasswordReset'>
  ): Promise<ICommandOutcome> {
    this.#services.requireMailer()
    /** Email key. */
    const emailKey = emailKeyOf(normalizeEmail(input.email))
    /** Now. */
    const now = ms(context.now())
    /** User id. */
    const userId = await context.tx.json<string>(StoreKey.identity.email(emailKey))
    /** User. */
    const user = userId === undefined ? undefined : await readUser(context.tx, userId)
    this.#services.log(IdentityText.resetRequested, { emailKey })
    if (user === undefined) return { output: { ok: true }, audit: null }
    /** Earlier token hash. */
    const earlierHash = await context.tx.json<string>(StoreKey.identity.resetByUser(user.id))
    /** Earlier record. */
    const earlier =
      earlierHash === undefined
        ? undefined
        : await context.tx.json<IResetRecord & { createdAt?: string }>(
            StoreKey.identity.reset(earlierHash)
          )
    if (earlier?.createdAt !== undefined && now - ms(earlier.createdAt) < 60000)
      return { output: { ok: true }, audit: null }
    if (earlierHash !== undefined) {
      /** Earlier reset record storage key. */
      const earlierKey = StoreKey.identity.reset(earlierHash)
      await context.tx.remove(earlierKey)
      if (earlier?.expiresAt !== undefined)
        await unregisterExpiry(context.tx, earlierKey, earlier.expiresAt)
    }
    /** Token. */
    const token = randomSecret()
    /** Hash. */
    const hash = sha256Hex(token)
    /** Reset record storage key and expiry timestamp. */
    const resetKey = StoreKey.identity.reset(hash)
    const expiresAt = new Date(now + this.#services.config.resetTtlMs).toISOString()
    await context.tx.put(resetKey, {
      user: user.id,
      expiresAt,
      createdAt: context.now()
    })
    await registerExpiry(context.tx, resetKey, expiresAt)
    await context.tx.put(StoreKey.identity.resetByUser(user.id), hash)
    /** Link. */
    const link = IdentityText.resetLink(this.#services.config.origins.console, token)
    return {
      output: { ok: true },
      audit: null,
      afterCommit: [
        this.#services.mail({
          to: user.email,
          kind: MailKind.reset,
          subject: IdentityText.resetSubject,
          text: IdentityText.resetBody(link),
          link
        })
      ]
    }
  }

  /** `auth.resetPassword`: new hash, every session and personal token revoked, a new session. */
  async resetPassword(
    context: ICommandContext,
    input: ICommandInput<'auth.resetPassword'>
  ): Promise<ICommandOutcome> {
    /** Hash. */
    const hash = sha256Hex(input.token)
    /** Record (re-read inside the queue). */
    const reset = await context.tx.json<IResetRecord>(StoreKey.identity.reset(hash))
    /** User. */
    const user = reset === undefined ? undefined : await readUser(context.tx, reset.user)
    if (reset === undefined || user === undefined) {
      this.#services.log(IdentityText.linkUnresolved, {})
      throw new CatalogFailure(Code.resetLinkInvalid)
    }
    if (ms(reset.expiresAt) <= ms(context.now()))
      throw new CatalogFailure(Code.resetLinkInvalid, {
        audit: { account: user.id },
        auditPrincipal: { id: user.id, actor: user.displayName }
      })
    /** Updated user. */
    const next: IUserRecord = {
      ...user,
      passwordHash: await hashPassword(input.password),
      version: user.version + 1
    }
    /** Consumed reset key. */
    const resetKey = StoreKey.identity.reset(hash)
    await writeUser(context.tx, next)
    await context.tx.remove(resetKey)
    await unregisterExpiry(context.tx, resetKey, reset.expiresAt)
    await context.tx.remove(StoreKey.identity.resetByUser(user.id))
    await this.#services.sessions.revokeUser(context.tx, user.id)
    await removePersonalTokensOf(context.tx, user.id)
    await this.#services.guard.clear(context.tx, user.emailKey)
    /** New session. */
    const session = await this.#services.sessions.issue(
      context.tx,
      this.#consoleSession(context.principal, user.id)
    )
    return {
      output: { user: userView(next) },
      audit: { account: user.id },
      auditPrincipal: { id: user.id, actor: user.displayName },
      session: { set: session.id, maxAgeSeconds: session.maxAgeSeconds }
    }
  }

  /** `auth.inviteInfo`: the link status; details only for a pending link. */
  async inviteInfo(
    context: ICommandContext,
    input: ICommandInput<'auth.inviteInfo'>
  ): Promise<ICommandOutcome> {
    /** Now. */
    const now = ms(context.now())
    /** Status. */
    const status = await this.#services.invites.linkStatus(context.tx, input.token, now)
    if (status.record === undefined) return { output: { status: status.status } }
    /** Record. */
    const record = status.record
    /** Tenant. */
    const tenant = await resolveTenant(context.tx, record.tenant)
    /** Inviter. */
    const inviter = await readUser(context.tx, record.invitedBy)
    return {
      output: {
        status: status.status,
        tenantName: tenant?.name ?? '',
        email: record.email,
        role: record.role,
        inviterName: inviter?.displayName ?? '',
        expiresInSeconds: Math.max(0, Math.ceil((ms(record.expiresAt) - now) / 1000))
      }
    }
  }

  /** `auth.me`: user, tenants with `can`, default tenant, and the editor binding of editor sessions. */
  async me(context: ICommandContext): Promise<ICommandOutcome> {
    /** User. */
    const user = (await readUser(context.tx, userIdOf(context))) as IUserRecord
    /** Tenants. */
    const tenants = await tenantsOf(context.tx, user.id)
    /** Binding of an editor session. */
    const bound = context.principal.session?.record.bound
    /** Current editor access. */
    const access =
      bound === undefined
        ? undefined
        : await this.#services.checker.editorAccess(
            context.tx,
            context.principal,
            bound.tenant,
            bound.workspace,
            bound.project
          )
    /** Default tenant the user chose; omitted from the output when there is none. */
    const defaultTenant = defaultTenantOf(user, tenants)
    return {
      output: {
        user: userView(user),
        tenants,
        ...(defaultTenant === undefined ? {} : { defaultTenant }),
        ...(bound === undefined || access === undefined ? {} : { editor: { ...bound, access } })
      }
    }
  }

  /** `auth.updateProfile`: display name and avatar (only the user's own uploads). */
  async updateProfile(
    context: ICommandContext,
    input: ICommandInput<'auth.updateProfile'>
  ): Promise<ICommandOutcome> {
    /** User. */
    const user = (await readUser(context.tx, userIdOf(context))) as IUserRecord
    /** Account audit scope. */
    const audit = { account: user.id }
    if (user.version !== input.expectedVersion)
      throw new CatalogFailure(Code.versionConflict, { audit })
    /** Next avatar. */
    let avatar = user.avatar
    if (input.avatar !== undefined) {
      if (input.avatar === null) avatar = undefined
      else {
        /** Hash part of `asset:<hash>`. */
        const hash = input.avatar.startsWith('asset:') ? input.avatar.slice('asset:'.length) : ''
        if ((await context.tx.json(StoreKey.identity.avatarMeta(user.id, hash))) === undefined)
          throw new CatalogFailure(Code.avatarInvalid, { audit })
        avatar = input.avatar
      }
      await this.#pruneAvatars(context.tx, user.id, avatar)
    }
    /** Updated user. */
    const { avatar: _old, ...rest } = user
    /** Next record. */
    const next: IUserRecord = {
      ...rest,
      ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
      ...(avatar === undefined ? {} : { avatar }),
      version: user.version + 1
    }
    await writeUser(context.tx, next)
    return { output: { user: userView(next) }, audit }
  }

  /** Deletes the user's avatar bytes other than `keep`; linear in the user's avatars. */
  async #pruneAvatars(tx: ICatalogKv, user: string, keep: string | undefined): Promise<void> {
    /** Index prefix. */
    const prefix = StoreKey.identity.avatarMetaPrefix(user)
    for (const entry of await tx.scan<string>(prefix)) {
      /** Hash. */
      const hash = entry.key.slice(prefix.length)
      if (`asset:${hash}` === keep) continue
      await tx.removeBytes(StoreKey.identity.avatar(user, hash))
      await tx.remove(entry.key)
    }
  }

  /** `PUT /me/avatar/:hash`: PNG, JPEG or WebP up to 1 MiB whose magic bytes and hash match. */
  async avatarUpload(context: IByteContext, limiter: WriteLimiter): Promise<Response> {
    if (
      context.principal.credentialHash !== undefined &&
      !limiter.admit(
        context.principal.credentialHash,
        WRITE_LIMIT_PER_MINUTE,
        Date.parse(context.now())
      )
    )
      throw new CatalogFailure(Code.rateLimited)
    /** Bytes. */
    const bytes = new Uint8Array(await context.request.arrayBuffer())
    /** Declared type. */
    const type = (context.request.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''
    /** Sniffed file-head type. */
    const sniffed = sniffAsset(bytes)
    if (
      !AVATAR_TYPES.has(type) ||
      sniffed === undefined ||
      AssetType[sniffed] !== type ||
      bytes.length > AVATAR_MAX_BYTES ||
      (await hashBytes(bytes)) !== context.params.hash
    )
      throw new CatalogFailure(Code.avatarInvalid)
    /** User. */
    const user = context.principal.id
    await context.store.transaction(async (tx) => {
      await tx.putBytes(StoreKey.identity.avatar(user, context.params.hash as string), bytes)
      // The type record lists the owner's avatars by prefix, so pruning is linear in them.
      await tx.put(StoreKey.identity.avatarMeta(user, context.params.hash as string), type)
    })
    return new Response(
      JSON.stringify({ ok: true, output: { avatar: `asset:${context.params.hash}` } }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' }
      }
    )
  }

  /** `GET /avatars/:user/:hash`: any user session; editor sessions only for bound-tenant members. */
  async avatarRead(context: IByteContext): Promise<Response> {
    /** Owner. */
    const owner = context.params.user as string
    /** Binding of an editor session. */
    const bound = context.principal.session?.record.bound
    if (
      bound !== undefined &&
      (await tenantRoleOf(context.store.kv, bound.tenant, owner)) === undefined
    )
      throw new CatalogFailure(Code.scopeNotFound)
    /** Bytes. */
    const bytes = await context.store.kv.bytes(
      StoreKey.identity.avatar(owner, context.params.hash as string)
    )
    /** Stored type. */
    const type = await context.store.kv.json<string>(
      StoreKey.identity.avatarMeta(owner, context.params.hash as string)
    )
    if (bytes === null) throw new CatalogFailure(Code.scopeNotFound)
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': type ?? 'application/octet-stream',
        'cache-control': ByteHeader.privateImmutable,
        'x-content-type-options': ByteHeader.nosniff
      }
    })
  }

  /** Verifies the current password under the lockout rules; failures count and are audited. */
  async #verifyCurrent(
    context: ICommandContext,
    user: IUserRecord,
    password: string
  ): Promise<void> {
    /** Now. */
    const now = ms(context.now())
    /** Account audit. */
    const audit = { account: user.id }
    await this.#services.guard.assertUnlocked(context.tx, user.emailKey, now, audit)
    if (!(await verifyPassword(password, user.passwordHash))) {
      await this.#services.guard.recordFailure(context.tx, user.emailKey, now)
      throw new CatalogFailure(Code.credentialsInvalid, { keepWrites: true, audit })
    }
  }

  /** `auth.requestEmailChange`: confirm mail to the new address, notice to the old one. */
  async requestEmailChange(
    context: ICommandContext,
    input: ICommandInput<'auth.requestEmailChange'>
  ): Promise<ICommandOutcome> {
    this.#services.requireMailer()
    /** User. */
    const user = (await readUser(context.tx, userIdOf(context))) as IUserRecord
    await this.#verifyCurrent(context, user, input.currentPassword)
    /** New email. */
    const newEmail = normalizeEmail(input.newEmail, 'newEmail')
    /** New key. */
    const newEmailKey = emailKeyOf(newEmail)
    /** Account audit. */
    const audit = { account: user.id }
    if (!this.#services.signupByEmail.admit(newEmailKey, ms(context.now())))
      throw new CatalogFailure(Code.rateLimited, { audit })
    if ((await context.tx.json(StoreKey.identity.email(newEmailKey))) !== undefined)
      throw new CatalogFailure(Code.emailTaken, { audit })
    /** Earlier request. */
    const earlier = await context.tx.json<string>(StoreKey.identity.emailChangeByUser(user.id))
    if (earlier !== undefined) {
      /** Earlier email-change key and record (to unregister its expiry index). */
      const earlierKey = StoreKey.identity.emailChange(earlier)
      const earlierRecord = await context.tx.json<IEmailChangeRecord>(earlierKey)
      await context.tx.remove(earlierKey)
      if (earlierRecord !== undefined)
        await unregisterExpiry(context.tx, earlierKey, earlierRecord.expiresAt)
    }
    /** Token. */
    const token = randomSecret()
    /** Hash. */
    const hash = sha256Hex(token)
    /** Email change record key and expiry timestamp. */
    const changeKey = StoreKey.identity.emailChange(hash)
    const expiresAt = new Date(ms(context.now()) + this.#services.config.resetTtlMs).toISOString()
    await context.tx.put(changeKey, {
      user: user.id,
      newEmail,
      newEmailKey,
      expiresAt
    } satisfies IEmailChangeRecord)
    await registerExpiry(context.tx, changeKey, expiresAt)
    await context.tx.put(StoreKey.identity.emailChangeByUser(user.id), hash)
    /** Link. */
    const link = IdentityText.emailChangeLink(this.#services.config.origins.console, token)
    return {
      output: { ok: true, expiresInSeconds: this.#services.config.resetTtlMs / 1000 },
      audit,
      afterCommit: [
        this.#services.mail({
          to: newEmail,
          kind: MailKind.emailChange,
          subject: IdentityText.emailChangeSubject,
          text: IdentityText.emailChangeBody(link),
          link
        }),
        this.#services.mail({
          to: user.email,
          kind: MailKind.emailChangeNotice,
          subject: IdentityText.emailChangeNoticeSubject,
          text: IdentityText.emailChangeNoticeBody(newEmail)
        })
      ]
    }
  }

  /** `auth.confirmEmailChange`: swaps the email index after re-checking the new address. */
  async confirmEmailChange(
    context: ICommandContext,
    input: ICommandInput<'auth.confirmEmailChange'>
  ): Promise<ICommandOutcome> {
    /** Hash. */
    const hash = sha256Hex(input.token)
    /** Change record. */
    const change = await context.tx.json<IEmailChangeRecord>(StoreKey.identity.emailChange(hash))
    /** User. */
    const user = change === undefined ? undefined : await readUser(context.tx, change.user)
    if (change === undefined || user === undefined) {
      this.#services.log(IdentityText.linkUnresolved, {})
      throw new CatalogFailure(Code.emailChangeLinkInvalid)
    }
    /** Account audit. */
    const audit = { account: user.id }
    /** Resolved user principal for the audit record. */
    const auditPrincipal = { id: user.id, actor: user.displayName }
    if (ms(change.expiresAt) <= ms(context.now()))
      throw new CatalogFailure(Code.emailChangeLinkInvalid, { audit, auditPrincipal })
    /** Consumed email-change key. */
    const changeKey = StoreKey.identity.emailChange(hash)
    await context.tx.remove(changeKey)
    await unregisterExpiry(context.tx, changeKey, change.expiresAt)
    await context.tx.remove(StoreKey.identity.emailChangeByUser(user.id))
    if ((await context.tx.json(StoreKey.identity.email(change.newEmailKey))) !== undefined)
      throw new CatalogFailure(Code.emailTaken, { audit, auditPrincipal, keepWrites: true })
    await context.tx.remove(StoreKey.identity.email(user.emailKey))
    await context.tx.put(StoreKey.identity.email(change.newEmailKey), user.id)
    await this.#services.guard.clear(context.tx, user.emailKey)
    await writeUser(context.tx, {
      ...user,
      email: change.newEmail,
      emailKey: change.newEmailKey,
      version: user.version + 1
    })
    return { output: { email: change.newEmail }, audit, auditPrincipal }
  }

  /** `auth.changePassword`: new hash; other sessions (not the current one and its children) end. */
  async changePassword(
    context: ICommandContext,
    input: ICommandInput<'auth.changePassword'>
  ): Promise<ICommandOutcome> {
    /** User. */
    const user = (await readUser(context.tx, userIdOf(context))) as IUserRecord
    await this.#verifyCurrent(context, user, input.currentPassword)
    await writeUser(context.tx, {
      ...user,
      passwordHash: await hashPassword(input.newPassword),
      version: user.version + 1
    })
    await this.#services.sessions.revokeUser(context.tx, user.id, context.principal.session?.hash)
    await this.#services.guard.clear(context.tx, user.emailKey)
    return { output: { ok: true }, audit: { account: user.id } }
  }

  /** `auth.listSessions`: the user's live sessions (expired ones are deleted while listing). */
  async listSessions(
    context: ICommandContext,
    input: ICommandInput<'auth.listSessions'> = {}
  ): Promise<ICommandOutcome> {
    /** Now. */
    const now = ms(context.now())
    /** Prefix of this user's session reverse index. */
    const prefix = StoreKey.identity.sessionByUserPrefix(userIdOf(context))
    /** Page limit. */
    const limit = input.limit ?? 50
    /**
     * Exclusive scan key bound past `cursor` (`~` sorts after all lowercase hex hashes sharing a
     * 16-char publicId).
     */
    let after =
      input.cursor === undefined
        ? undefined
        : prefix + (input.cursor.length === 16 ? `${input.cursor}~` : input.cursor)
    /** Live session rows collected up to `limit + 1`. */
    const items: Record<string, unknown>[] = []
    while (items.length <= limit) {
      /** Batch scanned from the index. */
      const batch = await context.tx.scan(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: limit + 1
      })
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        /** Session hash. */
        const hash = entry.key.slice(prefix.length)
        /** Live session record (expired entries are deleted inside `read`). */
        const record = await this.#services.sessions.read(context.tx, hash)
        if (record === undefined) continue
        items.push({
          publicId: publicIdOf(hash),
          app: record.app,
          device: record.device,
          ...(record.source === '' ? {} : { source: record.source }),
          lastUsedSecondsAgo: Math.max(0, Math.floor((now - ms(record.slidAt)) / 1000)),
          current: hash === context.principal.session?.hash,
          ...(record.bound === undefined ? {} : { project: record.bound.project }),
          ...(record.parent === undefined ? {} : { parent: publicIdOf(record.parent) })
        })
        if (items.length > limit) break
      }
      if (batch.length < limit + 1) break
    }
    /** True when another live session follows this page. */
    const hasMore = items.length > limit
    /** Rows returned in this page. */
    const page = hasMore ? items.slice(0, limit) : items
    /** Last returned session public id as cursor. */
    const last = page.at(-1)?.publicId as string | undefined
    return {
      output: hasMore && last !== undefined ? { items: page, next: last } : { items: page }
    }
  }

  /** `auth.revokeSession`: one of the user's sessions by public id; the current one logs out. */
  async revokeSession(
    context: ICommandContext,
    input: ICommandInput<'auth.revokeSession'>
  ): Promise<ICommandOutcome> {
    /** Account audit. */
    const audit = { account: userIdOf(context) }
    /** Matching hash. */
    const hash = (await this.#services.sessions.hashesOfUser(context.tx, userIdOf(context))).find(
      (candidate) => publicIdOf(candidate) === input.publicId
    )
    if (hash === undefined) return { output: { removed: false }, audit }
    await this.#services.sessions.delete(context.tx, hash)
    return {
      output: { removed: true },
      audit,
      ...(hash === context.principal.session?.hash ? { session: { clear: true } } : {})
    }
  }

  /** `auth.revokeOtherSessions`: every session except the current one and its children. */
  async revokeOtherSessions(context: ICommandContext): Promise<ICommandOutcome> {
    /** Removed count. */
    const removed = await this.#services.sessions.revokeUser(
      context.tx,
      userIdOf(context),
      context.principal.session?.hash
    )
    return { output: { removed }, audit: { account: userIdOf(context) } }
  }

  /** `auth.setDefaultTenant`: the user must belong to the tenant. */
  async setDefaultTenant(
    context: ICommandContext,
    input: ICommandInput<'auth.setDefaultTenant'>
  ): Promise<ICommandOutcome> {
    /** User. */
    const user = (await readUser(context.tx, userIdOf(context))) as IUserRecord
    if ((await tenantRoleOf(context.tx, input.tenant, user.id)) === undefined)
      throw new CatalogFailure(Code.scopeNotFound, { audit: { account: user.id } })
    await writeUser(context.tx, { ...user, defaultTenant: input.tenant, version: user.version + 1 })
    return { output: { defaultTenant: input.tenant }, audit: { account: user.id } }
  }

  /** `auth.createPersonalToken`: the signer must read the narrowed scope. */
  async createPersonalToken(
    context: ICommandContext,
    input: ICommandInput<'auth.createPersonalToken'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = context.scope.tenant as string
    if (input.scope !== undefined) {
      /** Scope to read. */
      const scope: ICommandScope = { level: 'workspace', tenant, workspace: input.scope.workspace }
      /** Read check. */
      const result =
        input.scope.project === undefined
          ? await this.#services.checker.check(
              context.tx,
              context.principal,
              { kind: 'workspace', access: 'read' },
              scope,
              {}
            )
          : await this.#services.checker.check(
              context.tx,
              context.principal,
              { kind: 'project', access: 'read' },
              scope,
              {
                project: input.scope.project
              }
            )
      if (!result.ok) throw new CatalogFailure(Code.scopeNotFound)
    }
    /** Now. */
    const now = ms(context.now())
    /** Lifetime. */
    const lifetimeMs = input.expiresInDays * 86400000
    /** Token id. */
    const id = await freshPrincipalId(context.tx)
    /** Secret. */
    const token = await issuePersonalToken(context.tx, {
      id,
      user: userIdOf(context),
      tenant,
      label: input.label,
      ...(input.scope === undefined ? {} : { scope: input.scope }),
      access: input.access,
      createdAt: context.now(),
      expiresAt: new Date(now + lifetimeMs).toISOString()
    })
    return { output: { id, token, expiresInSeconds: lifetimeMs / 1000 }, targets: [{ module: id }] }
  }

  /** `auth.listPersonalTokens`: the caller's tokens in this tenant, without secrets or hashes. */
  async listPersonalTokens(
    context: ICommandContext,
    input: ICommandInput<'auth.listPersonalTokens'> = {}
  ): Promise<ICommandOutcome> {
    /** Now. */
    const now = ms(context.now())
    /** Reverse index prefix of this user's personal tokens in the route tenant. */
    const prefix = StoreKey.identity.patByUserPrefix(userIdOf(context), context.scope.tenant)
    /** Page limit. */
    const limit = input.limit ?? 50
    /** Exclusive scan key advancing past `cursor`. */
    let after = input.cursor === undefined ? undefined : prefix + encodeURIComponent(input.cursor)
    /** Unexpired token summaries collected up to `limit + 1`. */
    const items: {
      readonly id: string
      readonly label: string
      readonly scope?: IPersonalTokenRecord['scope']
      readonly access: IPersonalTokenRecord['access']
      readonly createdAt: string
      readonly expiresInSeconds: number
      readonly lastUsedSecondsAgo?: number
    }[] = []
    while (items.length <= limit) {
      /** Batch of token index entries. */
      const batch = await context.tx.scan<string>(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: limit + 1
      })
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        /** Stored token record. */
        const record = await context.tx.json<IPersonalTokenRecord>(
          StoreKey.identity.pat(entry.value)
        )
        if (record === undefined || ms(record.expiresAt) <= now) continue
        items.push({
          id: record.id,
          label: record.label,
          ...(record.scope === undefined ? {} : { scope: record.scope }),
          access: record.access,
          createdAt: record.createdAt,
          expiresInSeconds: Math.ceil((ms(record.expiresAt) - now) / 1000),
          ...(record.lastUsedAt === undefined
            ? {}
            : { lastUsedSecondsAgo: Math.floor((now - ms(record.lastUsedAt)) / 1000) })
        })
        if (items.length > limit) break
      }
      if (batch.length < limit + 1) break
    }
    /** True when another live token follows this page. */
    const hasMore = items.length > limit
    /** Rows returned in this page. */
    const page = hasMore ? items.slice(0, limit) : items
    /** Last token id as cursor. */
    const last = page.at(-1)?.id
    return {
      output: hasMore && last !== undefined ? { items: page, next: last } : { items: page }
    }
  }

  /** `auth.revokePersonalToken`: own tokens; tenant owners and admins revoke anyone's. */
  async revokePersonalToken(
    context: ICommandContext,
    input: ICommandInput<'auth.revokePersonalToken'>
  ): Promise<ICommandOutcome> {
    /** Tenant. */
    const tenant = context.scope.tenant as string
    /** Token. */
    const found = await personalTokenById(context.tx, tenant, input.id)
    if (found === undefined) return { output: { removed: false } }
    if (found.record.user !== userIdOf(context)) {
      /** Caller role. */
      const role = await tenantRoleOf(context.tx, tenant, userIdOf(context))
      if (role !== 'owner' && role !== 'admin') throw new CatalogFailure(Code.authForbidden)
    }
    await revokePersonalToken(context.tx, tenant, input.id)
    return {
      output: { removed: true },
      targets: [{ module: input.id }, { address: found.record.user }]
    }
  }
}
