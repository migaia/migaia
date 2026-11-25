import { hashBytes } from '@migaia/part-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { ExpirySweeper, registerExpiry, unregisterExpiry } from '../src/identity/expiry.ts'
import { PurgeRunner } from '../src/purge.ts'
import type { CatalogStore, ICatalogKv, IScanEntry, IScanRange } from '../src/store.ts'
import { StoreKey } from '../src/text.ts'
import { PASSWORD } from './identity/harness.ts'
import { Org } from './org.ts'

/** Fixtures to close. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** No-op callback for runner and sweeper log hooks. */
function noop(): void {
  return undefined
}

/** Extracts `key` values from a scanned entry list. */
function entryKeys(entries: readonly { readonly key: string }[]): string[] {
  return entries.map((entry) => entry.key)
}

/** Waits for `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Ignores a rejected promise during runner shutdown cleanup. */
async function stopQuietly(runner: PurgeRunner): Promise<void> {
  try {
    await runner.stop()
  } catch {
    return undefined
  }
}

/** Seeds an expired login-failure record and its expiry index entry in one transaction. */
function seedExpiredLoginFail(
  store: CatalogStore,
  targetKey: string,
  oldAt: string
): Promise<void> {
  return store.transaction(async (tx) => {
    await tx.put(targetKey, { count: 1, expiresAt: oldAt })
    await registerExpiry(tx, targetKey, oldAt)
  })
}

/** Restores `race2` when `PurgeRunner` reaches it during a due-project race test. */
async function restoreRace2OnDue(org: Org, session: string, queueKey: string): Promise<void> {
  if (queueKey.endsWith('/race2')) await org.ok('org.restoreProject', { project: 'race2' }, session)
}

/** Failing scan stub that simulates a transient storage read error. */
async function failScan(): Promise<never> {
  throw new Error('transient scan failure')
}

/**
 * Intercepts the first expiry-prefix scan on a store and concurrently refreshes the target record
 * to a later expiry timestamp before the sweeper deletes it.
 */
class ScanRefreshInterceptor {
  /** Underlying store whose transaction performs the concurrent refresh. */
  readonly #store: CatalogStore
  /** Original `kv.scan` function invoked via `Reflect.apply`. */
  readonly #realScan: ICatalogKv['scan']
  /** Target login-failure record key refreshed mid-sweep. */
  readonly #targetKey: string
  /** Original expired timestamp to unregister. */
  readonly #oldAt: string
  /** Refreshed future timestamp to write and register. */
  readonly #newAt: string
  /** Whether the one-shot interception has already fired. */
  #intercepted = false

  /** Captures the original scan function and refresh timestamps. */
  constructor(store: CatalogStore, targetKey: string, oldAt: string, newAt: string) {
    this.#store = store
    this.#realScan = store.kv.scan
    this.#targetKey = targetKey
    this.#oldAt = oldAt
    this.#newAt = newAt
  }

  /** Installs this interceptor on the store's root KV view via an object literal. */
  install(): void {
    Object.assign(this.#store.kv, {
      scan: <T>(prefix: string, range?: IScanRange) => this.scan<T>(prefix, range)
    })
  }

  /** Runs the real scan and triggers one concurrent refresh on the expiry prefix. */
  async scan<T>(prefix: string, range?: IScanRange): Promise<IScanEntry<T>[]> {
    /** Real scan result. */
    const result = (await Reflect.apply(this.#realScan, this.#store.kv, [
      prefix,
      range
    ])) as IScanEntry<T>[]
    if (!this.#intercepted && prefix === StoreKey.identity.expirePrefix()) {
      this.#intercepted = true
      await this.#store.transaction((tx) => this.#refresh(tx))
    }
    return result
  }

  /** Replaces the expired record and index entry with a refreshed future expiry. */
  async #refresh(tx: ICatalogKv): Promise<void> {
    await unregisterExpiry(tx, this.#targetKey, this.#oldAt)
    await tx.put(this.#targetKey, { count: 2, expiresAt: this.#newAt })
    await registerExpiry(tx, this.#targetKey, this.#newAt)
  }
}

describe('scheduled purge', () => {
  it('skips a project restored between the scan and its transaction and removes orphan module bytes', async () => {
    const org = await Org.open()
    open.push(org)
    await org.project('race2')
    await org.project('orphan')
    // A module uploaded without its snapshot (the snapshot upload failed).
    const module = new TextEncoder().encode('export default 1\n')
    const file = `${(await hashBytes(module)).slice('sha256-'.length)}.js`
    const uploaded = await org.h.request(
      'PUT',
      `/t/${org.tenant}/w/shop/p/orphan/m/${file}`,
      module,
      {
        session: org.owner.session,
        headers: { 'content-type': 'text/javascript' }
      }
    )
    expect(uploaded.status).toBe(200)
    await org.ok('org.deleteProject', { project: 'race2', confirm: 'race2' })
    await org.ok('org.deleteProject', { project: 'orphan', confirm: 'orphan' })
    org.h.advance(30 * 86400000 + 1000)
    const login = await org.h.call('auth.login', { email: 'o@x.io', password: PASSWORD })
    const session = login.headers.get('part-session-set') as string
    const before = JSON.stringify(await org.h.store.kv.scan(`t/${org.tenant}/w/shop/p/race2/`))
    const runner = new PurgeRunner({
      store: org.h.store,
      queue: org.h.service.engine.queue,
      audit: org.h.service.audit,
      clock: () => org.h.now,
      log: noop,
      onDue: (queueKey) => restoreRace2OnDue(org, session, queueKey)
    })
    expect(await runner.run()).toBe(1)
    expect((await org.cmd('draft.get', { project: 'race2' }, session)).status).toBe(200)
    const after = JSON.parse(
      JSON.stringify(await org.h.store.kv.scan(`t/${org.tenant}/w/shop/p/race2/`))
    ) as {
      key: string
    }[]
    expect(entryKeys(after)).toEqual(entryKeys(JSON.parse(before) as { key: string }[]))
    expect(await org.h.store.kv.bytes(`t/${org.tenant}/w/shop/p/orphan/module/${file}`)).toBeNull()
    expect(await org.keys('w/shop/p/orphan/')).toEqual([])
  })

  it('preserves a refreshed record when an older expiry index entry is swept concurrently', async () => {
    /** Fixture for expiry sweeper TOCTOU test. */
    const org = await Org.open()
    open.push(org)
    /** Simulated login-fail key and expiry timestamps. */
    const targetKey = StoreKey.identity.loginFail('toctou-email-key')
    const oldAt = new Date(org.h.now - 1000).toISOString()
    const newAt = new Date(org.h.now + 60000).toISOString()
    await seedExpiredLoginFail(org.h.store, targetKey, oldAt)

    // Intercept scan so that right after the sweeper reads due entries, a concurrent refresh
    // removes the old index key and writes a refreshed record with a later expiry.
    new ScanRefreshInterceptor(org.h.store, targetKey, oldAt, newAt).install()

    const sweeper = new ExpirySweeper({
      store: org.h.store,
      clock: () => org.h.now,
      log: noop,
      tables: []
    })
    const deleted = await sweeper.run()
    expect(deleted).toBe(0)
    expect(await org.h.store.kv.json(targetKey)).toEqual({ count: 2, expiresAt: newAt })
  })

  it('catches and logs transient scan rejections when PurgeRunner.start runs', async () => {
    /** Fixture providing queue and audit dependencies. */
    const org = await Org.open()
    open.push(org)
    /** Captured log entries. */
    const logged: string[] = []
    /** Store stub whose kv.scan rejects to simulate a transient error. */
    const failingStore = {
      ...org.h.store,
      kv: {
        ...org.h.store.kv,
        scan: failScan
      }
    } as unknown as typeof org.h.store
    /** Runner configured with the failing store. */
    const runner = new PurgeRunner({
      store: failingStore,
      queue: org.h.service.engine.queue,
      audit: org.h.service.audit,
      clock: () => org.h.now,
      log: (msg) => logged.push(msg)
    })
    runner.start(60000)
    await sleep(20)
    await stopQuietly(runner)
    expect(logged.length).toBeGreaterThan(0)
  })
})
