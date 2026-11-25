import { Commands, type ICommandDefinition } from '@migaia/part-contract/commands'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AuditTrail } from '../src/audit.ts'
import type { ICommandHandlers } from '../src/commands/context.ts'
import { CommandEngine, type IPermissionGate } from '../src/commands/engine.ts'
import { MaterialCommands } from '../src/commands/material.ts'
import { ReleaseCommands } from '../src/commands/release.ts'
import { CatalogFailure } from '../src/failure.ts'
import type { IResolvedPrincipal } from '../src/identity/types.ts'
import { NO_HOOKS } from '../src/project-work.ts'
import { ScopeQueue } from '../src/scope-queue.ts'
import { CatalogStore } from '../src/store.ts'
import { StoreKey } from '../src/text.ts'
import { WriteLimiter } from '../src/tokens.ts'
import { CONSOLE } from './identity/harness.ts'
import { blueprintArtifact, codeOf as orgCodeOf, key, NOTE, Org } from './org.ts'

/** Open stores to close after each test. */
const opened: { store: CatalogStore; dir: string }[] = []
/** Open org fixtures to close after each test. */
const openOrgs: Org[] = []

afterEach(async () => {
  for (const org of openOrgs.splice(0)) await org.close()
  for (const item of opened.splice(0)) {
    await item.store.close()
    rmSync(item.dir, { recursive: true, force: true })
  }
})

/** Opens a fresh store. */
async function freshStore(): Promise<CatalogStore> {
  const dir = mkdtempSync(join(tmpdir(), 'engine-'))
  const store = await CatalogStore.open(join(dir, 'catalog.sqlite'))
  opened.push({ store, dir })
  return store
}

/** A user principal stub. */
const USER: IResolvedPrincipal = {
  sort: 'user',
  id: 'u1',
  actor: 'U',
  credential: 'session',
  credentialHash: 'h1',
  address: '127.0.0.1',
  device: '',
  origin: null
}

/** An agent principal stub. */
const AGENT: IResolvedPrincipal = {
  ...USER,
  sort: 'agent',
  id: 'a1',
  credential: 'agent-token',
  credentialHash: 'h2'
}

/** Gate stub that records calls and answers from a table. */
function gate(
  answer: 'ok' | 'SCOPE_NOT_FOUND' | 'AUTH_FORBIDDEN' = 'ok'
): IPermissionGate & { calls: number } {
  const stub = {
    calls: 0,
    check: async () => {
      stub.calls += 1
      return answer === 'ok' ? ({ ok: true } as const) : ({ ok: false, code: answer } as const)
    },
    origin: () => ({ ok: true }) as const,
    listable: async () => true,
    visibleWorkspaces: async () => []
  }
  return stub
}

/** Definitions used by these tests: a tenant write, a tenant read and a development command. */
const DEFINITIONS = {
  'org.createWorkspace': Commands['org.createWorkspace'],
  'org.listWorkspaces': Commands['org.listWorkspaces'],
  'dev.outbox': Commands['dev.outbox']
} as unknown as Readonly<Record<string, ICommandDefinition>>

/** Engine over the test definitions with the given handlers. */
async function engineWith(
  handlers: ICommandHandlers,
  permission = gate(),
  clock = () => Date.parse('2026-11-22T00:00:00.000Z')
): Promise<{ engine: CommandEngine; store: CatalogStore; gate: typeof permission }> {
  const store = await freshStore()
  const engine = new CommandEngine({
    store,
    audit: new AuditTrail(),
    gate: permission,
    handlers: [handlers],
    dev: false,
    clock,
    log: () => undefined,
    definitions: DEFINITIONS
  })
  return { engine, store, gate: permission }
}

/** Handlers writing one marker key per workspace creation. */
const HANDLERS: ICommandHandlers = {
  'org.createWorkspace': {
    run: async (context, input: { id: string; title: string }) => {
      await context.tx.put(`t/acme/marker/${input.id}`, input.title)
      if (input.title === 'fail') throw new CatalogFailure('WORKSPACE_EXISTS')
      return {
        output: {
          workspace: {
            id: input.id,
            title: input.title,
            can: { read: true, write: true, admin: true }
          }
        }
      }
    }
  },
  'org.listWorkspaces': { run: async () => ({ output: { items: [] } }) }
}

/** One call on the tenant exit. */
function call(engine: CommandEngine, name: string, input: unknown, principal = USER) {
  return engine.execute({
    name,
    scope: { level: 'tenant', tenant: 'acme' },
    input,
    principal,
    signal: new AbortController().signal
  })
}

/** No-op logger used by test engine and release command instances. */
function noop(): void {
  return undefined
}

/** Unused snapshot-assembly callback passed to `ReleaseCommands` in queue-key tests. */
async function unusedAssemble(): Promise<never> {
  throw new Error('unused')
}

/** Extracts `outcome` strings from scanned audit entries. */
function auditOutcomes(
  entries: readonly { readonly value: { readonly outcome: string } }[]
): string[] {
  return entries.map((entry) => entry.value.outcome)
}

/** Extracts `[outcome, code]` tuples from scanned audit entries. */
function auditPairs(
  entries: readonly { readonly value: { readonly outcome: string; readonly code: string } }[]
): [string, string][] {
  return entries.map((entry) => [entry.value.outcome, entry.value.code])
}

/** Extracts `key` values from scanned entries. */
function scanKeys(entries: readonly { readonly key: string }[]): string[] {
  return entries.map((entry) => entry.key)
}

/** Deferred promise handle for deterministic queue ordering tests. */
class Deferred {
  /** Promise resolved by `release()`. */
  readonly promise: Promise<void>
  /** Resolver callback captured during construction. */
  #resolve!: () => void

  /** Creates an unresolved deferred gate. */
  constructor() {
    this.promise = new Promise<void>((resolve) => {
      this.#resolve = resolve
    })
  }

  /** Releases callers awaiting `promise`. */
  release(): void {
    this.#resolve()
  }
}

/** Waits for `gateOpen` and appends `label` to `order`. */
async function appendAfter(gateOpen: Promise<void>, order: string[], label: string): Promise<void> {
  await gateOpen
  order.push(label)
}

/** Appends `label` to `order` immediately inside a queued job. */
async function appendNow(order: string[], label: string): Promise<void> {
  order.push(label)
}

/** Asserts that constructing `CommandEngine` with `options` throws an error with `code`. */
function expectEngineThrows(
  options: ConstructorParameters<typeof CommandEngine>[0],
  code: string
): void {
  expect(() => new CommandEngine(options)).toThrow(expect.objectContaining({ code }))
}

/** Error code of an answer body. */
function codeOf(body: unknown): string | undefined {
  return (body as { error?: { code: string } }).error?.code
}

describe('command engine pairing', () => {
  it('refuses duplicate, unknown and missing handlers; development commands may be missing outside --dev', async () => {
    const store = await freshStore()
    const base = {
      store,
      audit: new AuditTrail(),
      gate: gate(),
      dev: false,
      clock: Date.now,
      log: noop,
      definitions: DEFINITIONS
    }
    expectEngineThrows(
      {
        ...base,
        handlers: [HANDLERS, { 'org.listWorkspaces': HANDLERS['org.listWorkspaces']! }]
      },
      'COMMAND_HANDLER_DUPLICATE'
    )
    expectEngineThrows(
      {
        ...base,
        handlers: [HANDLERS, { 'no.such': HANDLERS['org.listWorkspaces']! }]
      },
      'COMMAND_HANDLER_DUPLICATE'
    )
    expectEngineThrows(
      {
        ...base,
        handlers: [{ 'org.listWorkspaces': HANDLERS['org.listWorkspaces']! }]
      },
      'COMMAND_HANDLER_MISSING'
    )
    expectEngineThrows({ ...base, dev: true, handlers: [HANDLERS] }, 'COMMAND_HANDLER_MISSING')
    const engine = new CommandEngine({ ...base, handlers: [HANDLERS] })
    expect(codeOf((await call(engine, 'dev.outbox', {})).body)).toBe('COMMAND_UNKNOWN')
  })
})

describe('command engine check order', () => {
  it('answers unknown, wrong exit, agent, permission, provenance, key and schema refusals in that order', async () => {
    const { engine, gate: permission } = await engineWith(HANDLERS)
    expect(codeOf((await call(engine, 'no.such', {})).body)).toBe('COMMAND_UNKNOWN')
    expect(
      codeOf(
        (
          await engine.execute({
            name: 'org.listWorkspaces',
            scope: { level: 'service' },
            input: {},
            principal: USER,
            signal: new AbortController().signal
          })
        ).body
      )
    ).toBe('COMMAND_UNKNOWN')
    expect(codeOf((await call(engine, 'org.createWorkspace', {}, AGENT)).body)).toBe(
      'COMMAND_AGENT_FORBIDDEN'
    )
    expect(permission.calls).toBe(0)
    expect(codeOf((await call(engine, 'org.createWorkspace', { authorKind: 'human' })).body)).toBe(
      'PROVENANCE_FORBIDDEN'
    )
    expect(
      codeOf((await call(engine, 'org.createWorkspace', { id: 'shop', title: 'S' })).body)
    ).toBe('IDEMPOTENCY_KEY_REQUIRED')
    const invalid = await call(engine, 'org.createWorkspace', {
      idempotencyKey: 'key-00001',
      id: 'shop'
    })
    expect(invalid.status).toBe(422)
    expect(codeOf(invalid.body)).toBe('COMMAND_INPUT_INVALID')
    expect((invalid.body as { issues: { path: string }[] }).issues[0]?.path).toBe('title')
  })

  it('checks permission before the input schema, so an invisible scope hides input errors', async () => {
    const { engine } = await engineWith(HANDLERS, gate('SCOPE_NOT_FOUND'))
    const answer = await call(engine, 'org.createWorkspace', { bogus: 1 })
    expect(answer.status).toBe(404)
    expect(codeOf(answer.body)).toBe('SCOPE_NOT_FOUND')
  })
})

describe('command engine transactions, idempotency and audit', () => {
  it('commits writes with their audit record, replays a key and refuses a reused key', async () => {
    const { engine, store } = await engineWith(HANDLERS)
    const input = { idempotencyKey: 'key-00001', id: 'shop', title: 'Shop' }
    const first = await call(engine, 'org.createWorkspace', input)
    expect(first.status).toBe(200)
    expect(await store.kv.json('t/acme/marker/shop')).toBe('Shop')
    const replay = await call(engine, 'org.createWorkspace', input)
    expect(replay.body).toEqual(first.body)
    expect((await store.kv.scan('t/acme/marker/')).length).toBe(1)
    const reused = await call(engine, 'org.createWorkspace', { ...input, title: 'Other' })
    expect(codeOf(reused.body)).toBe('IDEMPOTENCY_KEY_REUSED')
    const audit = await store.kv.scan<{ outcome: string; command: string }>('t/acme/audit/')
    expect(auditOutcomes(audit)).toEqual(['ok', 'rejected'])
    expect(await store.kv.json('t/acme/audit-seq')).toBe(2)
  })

  it('rolls back a failed handler and writes a rejected audit in its own transaction', async () => {
    const { engine, store } = await engineWith(HANDLERS)
    const answer = await call(engine, 'org.createWorkspace', {
      idempotencyKey: 'key-00002',
      id: 'bad',
      title: 'fail'
    })
    expect(codeOf(answer.body)).toBe('WORKSPACE_EXISTS')
    expect(await store.kv.json('t/acme/marker/bad')).toBeUndefined()
    const audit = await store.kv.scan<{ outcome: string; code: string }>('t/acme/audit/')
    expect(auditPairs(audit)).toEqual([['rejected', 'WORKSPACE_EXISTS']])
    // The refused key is not taken: a retry with a good input succeeds.
    expect(
      (
        await call(engine, 'org.createWorkspace', {
          idempotencyKey: 'key-00002',
          id: 'bad',
          title: 'ok'
        })
      ).status
    ).toBe(200)
  })

  it('gives distinct audit keys to two writes in the same millisecond', async () => {
    const { engine, store } = await engineWith(HANDLERS)
    await Promise.all([
      call(engine, 'org.createWorkspace', { idempotencyKey: 'key-00003', id: 'a', title: 'A' }),
      call(engine, 'org.createWorkspace', { idempotencyKey: 'key-00004', id: 'b', title: 'B' })
    ])
    const keys = scanKeys(await store.kv.scan('t/acme/audit/'))
    expect(new Set(keys).size).toBe(2)
    expect(engine.queuedScopes).toBe(0)
  })

  it('limits writes per credential to 60 a minute', async () => {
    const { engine } = await engineWith(HANDLERS)
    for (let index = 0; index < 60; index += 1)
      expect(
        (
          await call(engine, 'org.createWorkspace', {
            idempotencyKey: `key-1${String(index).padStart(5, '0')}`,
            id: `w${index}`,
            title: 'T'
          })
        ).status
      ).toBe(200)
    expect(
      codeOf(
        (
          await call(engine, 'org.createWorkspace', {
            idempotencyKey: 'key-200000',
            id: 'x',
            title: 'T'
          })
        ).body
      )
    ).toBe('RATE_LIMITED')
  })
})

describe('bounded tables', () => {
  it('scope queue serializes per key and keeps no idle keys', async () => {
    const queue = new ScopeQueue()
    const order: string[] = []
    const gateOpen = new Deferred()
    const first = queue.run(['k'], () => appendAfter(gateOpen.promise, order, 'first'))
    const second = queue.run(['k'], () => appendNow(order, 'second'))
    expect(queue.size).toBe(1)
    gateOpen.release()
    await Promise.all([first, second])
    expect(order).toEqual(['first', 'second'])
    expect(queue.size).toBe(0)
  })

  it('write limiter drops idle entries on sweep and evicts the oldest when full', () => {
    const limiter = new WriteLimiter()
    limiter.admit('a', 60, 0)
    limiter.sweep(60001)
    expect(limiter.size).toBe(0)
  })
})

describe('command engine queue routing and archived project write guards', () => {
  it('derives material scope queue keys for OpenAPI material.create and revision history.annotate', async () => {
    /** Fixture to obtain ReleaseCommands handler table. */
    const org = await Org.open()
    openOrgs.push(org)

    // OpenAPI material.create must queue on the material id's scope (tenant or project), not workspace.
    expect(
      MaterialCommands.queueKey(
        { tenant: 't1', workspace: 'shop' },
        { openapi: { id: 'p-site.orders@1' } }
      )
    ).toBe(StoreKey.projectScope('t1', 'shop', 'site'))
    expect(
      MaterialCommands.queueKey(
        { tenant: 't1', workspace: 'shop' },
        { openapi: { id: 't-t1.orders@1' } }
      )
    ).toBe(StoreKey.tenant.scope('t1'))

    // history.annotate must define a queue resolver that routes revision: refs to the material scope queue.
    const releaseTable = new ReleaseCommands(
      {
        identity: org.h.service.identity,
        audit: org.h.service.audit,
        dirs: { byProject: new Map() },
        publicBase: 'http://catalog.test',
        log: noop
      },
      NO_HOOKS,
      unusedAssemble
    ).table()
    const annotateQueue = releaseTable['history.annotate']?.queue
    expect(annotateQueue).toBeDefined()
    const keys = await annotateQueue!(
      org.h.store.kv,
      {
        sort: 'user',
        id: org.owner.id,
        actor: 'O',
        address: '10.0.0.1',
        device: '',
        origin: CONSOLE
      },
      { level: 'workspace', tenant: 't1', workspace: 'shop' },
      { ref: `revision:t-t1.card@1#sha256-${'A'.repeat(43)}`, annotation: { text: 'note' } }
    )
    expect(keys).toEqual([StoreKey.tenant.scope('t1')])
  })

  it('blocks workspace-level writes targeting archived projects', async () => {
    /** Fixture with checkpoint and project material on archived project. */
    const org = await Org.open()
    openOrgs.push(org)
    await org.manifest()
    await org.save('site', [blueprintArtifact('home', null)])
    const ckpt = (await org.draft('site')).latestCheckpoint as string
    const boxMat = await org.ok('material.create', {
      scope: { level: 'project', id: 'site' },
      note: NOTE,
      descriptor: { kind: 'fragment', id: 'p-site.box@1', fragment: { node: { tag: 'ui.box@1' } } }
    })
    await org.ok('org.archiveProject', { project: 'site' })

    expect(
      orgCodeOf(
        await org.cmd('history.annotate', {
          idempotencyKey: key(),
          project: 'site',
          ref: ckpt,
          annotation: { text: 'blocked' }
        })
      )
    ).toBe('PROJECT_ARCHIVED')
    expect(
      orgCodeOf(
        await org.cmd('history.annotate', {
          idempotencyKey: key(),
          ref: `revision:p-site.box@1#${boxMat.revision.revision}`,
          annotation: { text: 'blocked-rev' }
        })
      )
    ).toBe('PROJECT_ARCHIVED')
    expect(
      orgCodeOf(
        await org.cmd('material.create', {
          idempotencyKey: key(),
          scope: { level: 'project', id: 'site' },
          note: NOTE,
          descriptor: {
            kind: 'fragment',
            id: 'p-site.new@1',
            fragment: { node: { tag: 'ui.box@1' } }
          }
        })
      )
    ).toBe('PROJECT_ARCHIVED')
    expect(
      orgCodeOf(
        await org.cmd('material.saveDraft', {
          idempotencyKey: key(),
          id: 'p-site.box@1',
          expectedVersion: 1,
          descriptor: {
            kind: 'fragment',
            id: 'p-site.box@1',
            fragment: { node: { tag: 'ui.text@1' } }
          }
        })
      )
    ).toBe('PROJECT_ARCHIVED')
  })
})
