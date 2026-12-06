import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ICommandHandlers } from '../../src/commands/context.ts'
import { createAppClient } from '../../src/identity/app-clients.ts'
import type { IMailer, IProjectFact, IProjectFacts } from '../../src/identity/types.ts'
import { CatalogService } from '../../src/service.ts'
import { CatalogStore, type ICatalogKv } from '../../src/store.ts'

/** Console origin used by every harness. */
export const CONSOLE = 'http://localhost:5176'
/** Editor origin used by every harness. */
export const EDITOR = 'http://localhost:5174'
/** Public base address of published assets. */
export const PUBLIC_BASE = 'http://catalog.test'
/** A valid password. */
export const PASSWORD = 'correct horse battery'

/** In-memory project facts: the identity tests' stand-in for catalog-org's port. */
export class MemoryFacts implements IProjectFacts {
  /** Facts by `tenant/workspace/project`. */
  readonly facts = new Map<string, IProjectFact>()
  /** Number of `list` calls. */
  listCalls = 0

  /** Sets or deletes one fact. */
  set(
    tenant: string,
    workspace: string,
    fact: IProjectFact | undefined,
    id = fact?.id ?? ''
  ): void {
    if (fact === undefined) this.facts.delete(`${tenant}/${workspace}/${id}`)
    else this.facts.set(`${tenant}/${workspace}/${fact.id}`, fact)
  }

  /** One fact. */
  async get(
    _tx: ICatalogKv,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<IProjectFact | undefined> {
    return this.facts.get(`${tenant}/${workspace}/${project}`)
  }

  /** Facts of a workspace in id order. */
  async list(
    _tx: ICatalogKv,
    tenant: string,
    workspace: string,
    page: { readonly deleted: boolean; readonly limit: number }
  ): Promise<{ readonly items: readonly IProjectFact[] }> {
    this.listCalls += 1
    /** Facts. */
    const items = [...this.facts.entries()]
      .filter(
        ([key, fact]) =>
          key.startsWith(`${tenant}/${workspace}/`) && (fact.state === 'deleted') === page.deleted
      )
      .map(([, fact]) => fact)
    return { items: items.slice(0, page.limit) }
  }
}

/** Call options: credentials, headers and route. */
export type ICallOptions = {
  readonly session?: string
  readonly bearer?: string
  readonly appClient?: string
  readonly partAppClient?: string
  readonly origin?: string | null
  readonly tenant?: string
  readonly workspace?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly address?: string
}

/** One answer. */
export type IAnswer = {
  readonly status: number
  readonly body: Record<string, unknown> & { error?: { code: string }; output?: any; issues?: any }
  readonly text: string
  readonly headers: Headers
}

/** Idempotency key counter. */
let keySeq = 0

/** A fresh idempotency key. */
export function key(): string {
  keySeq += 1
  return `key-${String(keySeq).padStart(8, '0')}`
}

/** In-process catalog with a controllable clock, project fact stand-in and outbox. */
export class Harness {
  /** Service time. */
  now = Date.parse('2026-11-22T00:00:00.000Z')
  /** Assembled service. */
  readonly service: CatalogService
  /** Store. */
  readonly store: CatalogStore
  /** Data directory. */
  readonly dir: string
  /** Project facts stand-in. */
  readonly facts: MemoryFacts
  /** Logged lines. */
  readonly logs: { message: string; fields: Readonly<Record<string, unknown>> }[] = []

  /** Use `Harness.open`. */
  private constructor(
    store: CatalogStore,
    dir: string,
    facts: MemoryFacts,
    options: {
      dev?: boolean
      editor?: boolean
      inviteTtlMs?: number
      resetTtlMs?: number
      handlers?: ICommandHandlers
      mailer?: IMailer
      catalogFacts?: boolean
      projectDir?: string
      deadlineMs?: number
    }
  ) {
    this.store = store
    this.dir = dir
    this.facts = facts
    this.service = new CatalogService({
      store,
      identity: {
        origins: { console: CONSOLE, ...(options.editor === false ? {} : { editor: EDITOR }) },
        inviteTtlMs: options.inviteTtlMs ?? 7 * 86400000,
        resetTtlMs: options.resetTtlMs ?? 30 * 60000,
        dev: options.dev ?? true,
        clock: () => this.now
      },
      projectDir: options.projectDir,
      allowOrigins: [CONSOLE],
      log: (message, fields) => this.logs.push({ message, fields }),
      publicBase: PUBLIC_BASE,
      ...(options.deadlineMs === undefined ? {} : { deadlineMs: options.deadlineMs }),
      ...(options.catalogFacts === true ? {} : { facts }),
      ...(options.handlers === undefined ? {} : { handlers: [options.handlers] }),
      ...(options.mailer === undefined ? {} : { mailer: options.mailer })
    })
  }

  /** Opens a harness on a fresh data directory. */
  static async open(
    options: {
      dev?: boolean
      editor?: boolean
      inviteTtlMs?: number
      resetTtlMs?: number
      handlers?: ICommandHandlers
      mailer?: IMailer
      /** Use the catalog's own project index instead of the in-memory stand-in. */
      catalogFacts?: boolean
      /** Remote build project directory. */
      projectDir?: string
      /** Deadline of every command. */
      deadlineMs?: number
    } = {}
  ): Promise<Harness> {
    /** Directory. */
    const dir = mkdtempSync(join(tmpdir(), 'identity-'))
    return new Harness(
      await CatalogStore.open(join(dir, 'catalog.sqlite')),
      dir,
      new MemoryFacts(),
      options
    )
  }

  /** Advances the service clock. */
  advance(ms: number): void {
    this.now += ms
  }

  /** Sends one raw request. */
  async request(
    method: string,
    path: string,
    body: unknown,
    options: ICallOptions = {}
  ): Promise<IAnswer> {
    /** Headers. */
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...options.headers
    }
    if (options.session !== undefined) headers['ts-authorization'] = `Session ${options.session}`
    if (options.bearer !== undefined) headers['ts-authorization'] = `Bearer ${options.bearer}`
    if (options.appClient !== undefined)
      headers['ts-authorization'] = `AppClient ${options.appClient}`
    if (options.partAppClient !== undefined) headers['ts-app-client'] = options.partAppClient
    /** Origin header. */
    const origin = options.origin === undefined ? CONSOLE : options.origin
    if (origin !== null) headers.origin = origin
    /** Response. */
    const response = await this.service.server.handle(
      new Request(`http://catalog.test${path}`, {
        method,
        headers,
        ...(body === undefined
          ? {}
          : {
              body:
                typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body)
            })
      }),
      options.address ?? '10.0.0.1'
    )
    /** Text. */
    const text = await response.text()
    /** JSON body, when the response is JSON. */
    const parsed = (response.headers.get('content-type') ?? '').includes('json')
      ? (JSON.parse(text) as IAnswer['body'])
      : {}
    return { status: response.status, body: parsed, text, headers: response.headers }
  }

  /** Calls one command on the exit its route options name. */
  call(name: string, input: unknown, options: ICallOptions = {}): Promise<IAnswer> {
    /** Path. */
    const path =
      options.workspace !== undefined
        ? `/t/${options.tenant}/w/${options.workspace}/cmd/${name}`
        : options.tenant !== undefined
          ? `/t/${options.tenant}/cmd/${name}`
          : `/cmd/${name}`
    return this.request('POST', path, { input }, options)
  }

  /** Signs up a user; returns its id and console session. */
  async signup(
    email: string,
    displayName = 'User',
    password = PASSWORD
  ): Promise<{ id: string; session: string }> {
    /** Answer. */
    const answer = await this.call('auth.signup', { email, displayName, password })
    if (answer.status !== 200) throw new Error(answer.text)
    return {
      id: answer.body.output.user.id,
      session: answer.headers.get('ts-session-set') as string
    }
  }

  /** Creates an app client credential. */
  appClient(app: 'console' | 'editor'): Promise<string> {
    return this.store.transaction((tx) =>
      createAppClient(tx, app, new Date(this.now).toISOString())
    )
  }

  /** Mails in the outbox, oldest first. */
  async outbox(): Promise<{ to: string; kind: string; link?: string; text: string }[]> {
    return (
      await this.store.kv.scan<{ to: string; kind: string; link?: string; text: string }>(
        'id/outbox/'
      )
    ).map((entry) => entry.value)
  }

  /** Closes the service and removes the directory. */
  async close(): Promise<void> {
    await this.service.close()
    await this.store.close()
    rmSync(this.dir, { recursive: true, force: true })
  }
}

/** Error code of an answer. */
export function codeOf(answer: IAnswer): string | undefined {
  return answer.body.error?.code
}
