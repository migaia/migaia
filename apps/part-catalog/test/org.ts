import { hashBytes } from '@migaia/part-contract'
import type { ICommandHandlers } from '../src/commands/context.ts'
import type { ICatalogKv } from '../src/store.ts'
import { codeOf, Harness, key, type IAnswer, type ICallOptions } from './identity/harness.ts'

export { codeOf, key }

/** One signed-in user of a fixture. */
export type IUser = { readonly id: string; readonly session: string }

/** Minimal valid version note with a title. */
export const NOTE = { title: 'change' } as const

/**
 * A tenant owned by `owner` with workspaces `shop` and `ops` and project `site` in `shop`, all made
 * through the real identity and project commands, on the catalog's own project index.
 */
export class Org {
  /** In-process service. */
  readonly h: Harness
  /** Tenant owner. */
  readonly owner: IUser
  /** Tenant id (the owner's personal tenant). */
  readonly tenant: string

  /** Use `Org.open`. */
  private constructor(h: Harness, owner: IUser) {
    this.h = h
    this.owner = owner
    this.tenant = owner.id
  }

  /** Opens a fresh fixture. */
  static async open(
    options: {
      readonly projectDir?: string
      readonly deadlineMs?: number
      readonly handlers?: ICommandHandlers
    } = {}
  ): Promise<Org> {
    /** Harness. */
    const h = await Harness.open({ catalogFacts: true, ...options })
    /** Owner. */
    const owner = await h.signup('o@x.io', 'O')
    /** Fixture. */
    const org = new Org(h, owner)
    for (const workspace of ['shop', 'ops'])
      await h.call(
        'org.createWorkspace',
        { idempotencyKey: key(), id: workspace, title: workspace },
        { session: owner.session, tenant: org.tenant }
      )
    await org.project('site')
    return org
  }

  /** Calls a workspace-level command (project commands name `project` in their input). */
  cmd(
    name: string,
    input: Record<string, unknown>,
    who: string | ICallOptions = this.owner.session,
    workspace = 'shop'
  ): Promise<IAnswer> {
    /** Call options. */
    const options = typeof who === 'string' ? { session: who } : who
    return this.h.call(name, input, { tenant: this.tenant, workspace, ...options })
  }

  /** Calls a write command with a fresh idempotency key and returns its output, or throws. */
  async ok(
    name: string,
    input: Record<string, unknown>,
    who: string | ICallOptions = this.owner.session,
    workspace = 'shop'
  ): Promise<any> {
    /** Answer. */
    const answer = await this.cmd(name, { idempotencyKey: key(), ...input }, who, workspace)
    if (answer.status !== 200) throw new Error(`${name}: ${answer.text}`)
    return answer.body.output
  }

  /** Calls a read command and returns its output, or throws. */
  async read(
    name: string,
    input: Record<string, unknown>,
    who: string | ICallOptions = this.owner.session,
    workspace = 'shop'
  ): Promise<any> {
    /** Answer. */
    const answer = await this.cmd(name, input, who, workspace)
    if (answer.status !== 200) throw new Error(`${name}: ${answer.text}`)
    return answer.body.output
  }

  /** Creates a project in a workspace. */
  project(id: string, workspace = 'shop'): Promise<any> {
    return this.ok('org.createProject', { id, title: id }, this.owner.session, workspace)
  }

  /** Signs up, invites and accepts a member; grants optional access values. */
  async member(
    email: string,
    grants: readonly { scope: { workspace: string; project?: string }; access: string }[] = []
  ): Promise<IUser> {
    /** New user. */
    const user = await this.h.signup(email, email.split('@')[0])
    await this.h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email, role: 'member' }] },
      { session: this.owner.session, tenant: this.tenant }
    )
    /** Invite token from the outbox. */
    const token = (await this.h.outbox()).at(-1)?.link?.split('/#/invite/')[1] as string
    await this.h.call(
      'org.acceptInvite',
      { idempotencyKey: key(), token },
      { session: user.session }
    )
    for (const grant of grants) await this.grant(user.id, grant.scope, grant.access)
    return user
  }

  /** Grants one access value as the owner. */
  async grant(
    principal: string,
    scope: { workspace: string; project?: string },
    access: string
  ): Promise<void> {
    /** Answer. */
    const answer = await this.h.call(
      'org.grant',
      { idempotencyKey: key(), principal, scope, access },
      { session: this.owner.session, tenant: this.tenant, workspace: scope.workspace }
    )
    if (answer.status !== 200) throw new Error(answer.text)
  }

  /** An agent with the given grants and its bearer token. */
  async agent(
    grants: readonly { scope: { workspace: string; project?: string }; access: string }[]
  ): Promise<{ readonly id: string; readonly token: string }> {
    /** Principal. */
    const created = await this.h.call(
      'org.createPrincipal',
      { idempotencyKey: key(), title: 'Bot' },
      { session: this.owner.session, tenant: this.tenant }
    )
    /** Agent id. */
    const id = created.body.output.principal.id as string
    for (const grant of grants) await this.grant(id, grant.scope, grant.access)
    /** Issued token. */
    const issued = await this.h.call(
      'org.issueToken',
      { principal: id, label: 'bot', expiresInDays: 1 },
      { session: this.owner.session, tenant: this.tenant }
    )
    return { id, token: issued.body.output.token as string }
  }

  /** A personal access token of a user. */
  async pat(user: IUser, access: 'read' | 'write' = 'write'): Promise<string> {
    /** Answer. */
    const answer = await this.h.call(
      'auth.createPersonalToken',
      { label: 'cli', access, expiresInDays: 1 },
      { session: user.session, tenant: this.tenant }
    )
    if (answer.status !== 200) throw new Error(answer.text)
    return answer.body.output.token as string
  }

  /** Saves a changeset on the draft; returns the output. */
  async save(project: string, artifacts: readonly unknown[], extra: Record<string, unknown> = {}) {
    /** Draft version. */
    const version = (await this.draft(project)).version as number
    return this.ok('draft.save', { project, expectedVersion: version, artifacts, ...extra })
  }

  /** Current draft state. */
  async draft(project: string): Promise<any> {
    /** Answer. */
    const answer = await this.cmd('draft.get', { project })
    if (answer.status !== 200) throw new Error(answer.text)
    return answer.body.output.draft
  }

  /**
   * Uploads a descriptor manifest for a project (descriptors `ui.box@1` and `ui.text@1` unless
   * given) as the owner; returns its hash.
   */
  async manifest(
    project = 'site',
    descriptors: readonly Record<string, unknown>[] = [
      { kind: 'part', id: 'ui.box@1' },
      { kind: 'part', id: 'ui.text@1' }
    ],
    stores: readonly string[] = []
  ): Promise<string> {
    /** File bytes. */
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        format: 1,
        build: 'test',
        manifest: {
          format: 1,
          build: 'test',
          definitions: descriptors.map((descriptor) => descriptor.id),
          renderers: ['dom'],
          stores
        },
        descriptors
      })
    )
    /** Hash. */
    const hash = await hashBytes(bytes)
    /** Answer. */
    const answer = await this.h.request(
      'PUT',
      `/t/${this.tenant}/w/shop/p/${project}/manifests/${hash}`,
      bytes,
      { session: this.owner.session }
    )
    if (answer.status !== 200) throw new Error(answer.text)
    return hash
  }

  /** Uploads a snapshot made of `blueprints` (as `partom publish` would); returns its hash. */
  async snapshot(
    project: string,
    blueprints: readonly Record<string, unknown>[],
    tag = 'v1'
  ): Promise<string> {
    /** Snapshot bytes. */
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        lock: {
          format: 1,
          project,
          tag,
          blueprints: blueprints.map((blueprint) => ({
            id: blueprint.id,
            version: 1,
            hash: 'sha256-' + 'A'.repeat(43)
          })),
          definitions: ['ui.box@1'],
          modules: []
        },
        blueprints,
        descriptors: [{ kind: 'part', id: 'ui.box@1' }]
      })
    )
    /** Hash. */
    const hash = await hashBytes(bytes)
    /** Answer. */
    const answer = await this.h.request(
      'PUT',
      `/t/${this.tenant}/w/shop/p/${project}/snapshots/${hash}`,
      bytes,
      { session: this.owner.session }
    )
    if (answer.status !== 200) throw new Error(answer.text)
    return hash
  }

  /** Keys below a prefix of the tenant. */
  async keys(prefix = ''): Promise<string[]> {
    return (await this.h.store.kv.scan(`t/${encodeURIComponent(this.tenant)}/${prefix}`)).map(
      (entry) => entry.key
    )
  }

  /** Closes the service. */
  close(): Promise<void> {
    return this.h.close()
  }
}

/** A blueprint artifact that creates or replaces blueprint `id` with one node of `tag`. */
export function blueprintArtifact(
  id: string,
  base: string | null,
  root: Record<string, unknown> = { tag: 'ui.box@1' }
): Record<string, unknown> {
  return {
    kind: 'blueprint',
    id,
    base,
    patch: [{ op: 'add', path: '', value: { id, version: 1, root } }]
  }
}

/**
 * Makes the store's transactions fail: every write whose key `matches` (and whose call count the
 * predicate accepts) throws `error`. Returns a function that restores the original transaction.
 */
export function injectFailure(
  org: Org,
  matches: (key: string) => boolean,
  error: Error
): () => void {
  /** Store. */
  const store = org.h.store
  /** Original method. */
  const original = store.transaction
  store.transaction = (run) =>
    Reflect.apply(original, store, [(tx: ICatalogKv) => run(faulty(tx, matches, error))]) as never
  return () => {
    store.transaction = original
  }
}

/** A transaction view whose matching writes throw. */
function faulty(tx: ICatalogKv, matches: (key: string) => boolean, error: Error): ICatalogKv {
  return new Proxy(tx, {
    get(target, name) {
      /** Member. */
      const member = Reflect.get(target, name, target) as unknown
      if (typeof member !== 'function') return member
      return (...args: unknown[]) => {
        if ((name === 'put' || name === 'putBytes') && matches(args[0] as string)) throw error
        return Reflect.apply(member as (...a: unknown[]) => unknown, target, args)
      }
    }
  })
}
