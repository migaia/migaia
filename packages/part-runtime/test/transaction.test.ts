import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkProject, scanProject } from '../../part-host/src/index.ts'
import {
  CoreErrorCode,
  isTransactionalStore,
  runTransaction,
  Store,
  type ICodedError
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a temp metadata project with a transaction writing an external `source` store. */
function createUnsupportedTxProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-tx-check-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'btn'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'tx' }))
  writeFileSync(
    join(root, 'stores', 'local.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { count: 0 }\n`
  )
  writeFileSync(
    join(root, 'stores', 'ext.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ source: 'extStore' })\nexport const extStore = { getState: () => ({ count: 0 }), setState: () => {}, subscribe: () => () => {} }\n`
  )
  writeFileSync(
    join(root, 'parts', 'btn', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Btn', props: {}, events: ['press'] })\nexport function Btn() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'go',
        part: 'btn',
        on: {
          press: {
            steps: [
              {
                transaction: {
                  stores: ['local', 'ext'],
                  steps: [
                    { set: 'local.count', value: 1 },
                    { set: 'ext.count', value: 2 }
                  ]
                }
              }
            ]
          }
        }
      }
    })
  )
  return root
}

/** No-op cleanup returned by external store stubs without nested closures. */
function noop(): void {
  /* intentionally empty */
}

/** No-op subscribe implementation returning `noop`. */
function noopSubscribe(): () => void {
  return noop
}

describe('Cross-store atomic transactions', () => {
  it('commits writes across three stores and notifies each subscriber exactly once', () => {
    /** First participating store. */
    const account = new Store({ balance: 100 })
    /** Second participating store. */
    const ledger = new Store({ entries: [] as string[] })
    /** Third participating store. */
    const stats = new Store({ transfers: 0 })

    /** Subscriber spies for all three stores. */
    const accountSpy = vi.fn()
    const ledgerSpy = vi.fn()
    const statsSpy = vi.fn()
    const offA = account.subscribe(accountSpy)
    const offL = ledger.subscribe(ledgerSpy)
    const offS = stats.subscribe(statsSpy)

    try {
      runTransaction([account, ledger, stats], () => {
        account.setField('balance', 80)
        account.setField('balance', 75)
        ledger.patch([{ op: 'insert', path: 'entries', at: 'end', value: 'tx-1' }])
        stats.setField('transfers', 1)
        stats.setField('transfers', 2)
      })

      expect(account.get().balance).toBe(75)
      expect(ledger.get().entries).toEqual(['tx-1'])
      expect(stats.get().transfers).toBe(2)
      expect(accountSpy).toHaveBeenCalledTimes(1)
      expect(ledgerSpy).toHaveBeenCalledTimes(1)
      expect(statsSpy).toHaveBeenCalledTimes(1)
    } finally {
      offA()
      offL()
      offS()
    }
  })

  it('rolls back all three stores and rethrows the original error when step 3 fails (sync and async)', async () => {
    /** Three stores participating in a failing transaction. */
    const s1 = new Store({ value: 'v1' })
    const s2 = new Store({ value: 'v2' })
    const s3 = new Store({ value: 'v3' })

    /** Subscriber spies ensuring zero notifications on rollback. */
    const spy1 = vi.fn()
    const spy2 = vi.fn()
    const spy3 = vi.fn()
    const off1 = s1.subscribe(spy1)
    const off2 = s2.subscribe(spy2)
    const off3 = s3.subscribe(spy3)

    try {
      /** Original error thrown at step 3 (synchronous). */
      const syncOrigin = new Error('step 3 sync failure')
      /** Caught synchronous error. */
      let caughtSync: unknown
      try {
        runTransaction([s1, s2, s3], () => {
          s1.setField('value', 'dirty-1')
          s2.setField('value', 'dirty-2')
          s3.setField('value', 'dirty-3')
          throw syncOrigin
        })
      } catch (err) {
        caughtSync = err
      }
      expect(caughtSync).toBe(syncOrigin)
      expect(s1.get().value).toBe('v1')
      expect(s2.get().value).toBe('v2')
      expect(s3.get().value).toBe('v3')
      expect(spy1).toHaveBeenCalledTimes(0)
      expect(spy2).toHaveBeenCalledTimes(0)
      expect(spy3).toHaveBeenCalledTimes(0)

      /** Original error rejected at step 3 (asynchronous). */
      const asyncOrigin = new Error('step 3 async failure')
      /** Caught async rejection. */
      let caughtAsync: unknown
      try {
        await runTransaction([s1, s2, s3], async () => {
          s1.setField('value', 'async-1')
          s2.setField('value', 'async-2')
          await Promise.resolve()
          s3.setField('value', 'async-3')
          throw asyncOrigin
        })
      } catch (err) {
        caughtAsync = err
      }
      expect(caughtAsync).toBe(asyncOrigin)
      expect(s1.get().value).toBe('v1')
      expect(s2.get().value).toBe('v2')
      expect(s3.get().value).toBe('v3')
      expect(spy1).toHaveBeenCalledTimes(0)
      expect(spy2).toHaveBeenCalledTimes(0)
      expect(spy3).toHaveBeenCalledTimes(0)
    } finally {
      off1()
      off2()
      off3()
    }
  })

  it('rejects external stores without rollback support at runtime and during contract check', async () => {
    /** Built-in store paired with a plain external store lacking batch/rollback methods. */
    const builtin = new Store({ n: 1 })
    /** Plain external store object lacking transaction hooks. */
    const external = { getState: () => ({ n: 2 }), setState: noop, subscribe: noopSubscribe }
    expect(isTransactionalStore(builtin)).toBe(true)
    expect(isTransactionalStore(external)).toBe(false)

    /** Captured runtime transaction error. */
    let runtimeErr: ICodedError | undefined
    try {
      runTransaction([builtin, external as never], () => {
        builtin.setField('n', 99)
      })
    } catch (err) {
      runtimeErr = err as ICodedError
    }
    expect(runtimeErr?.source).toBe('part.runtime')
    expect(runtimeErr?.code).toBe(CoreErrorCode.TRANSACTION_UNSUPPORTED_STORE)
    expect(builtin.get().n).toBe(1)

    /** Contract check on a project whose transaction step writes an external `source` store. */
    const root = createUnsupportedTxProject()
    /** Scanned metadata project. */
    const project = await scanProject(root)
    /** Contract check findings. */
    const findings = checkProject(project)
    /** Error findings matching the unsupported external store in a transaction. */
    const txErrors = findings.filter(
      (f) => f.level === 'error' && f.message.includes('TRANSACTION_EXTERNAL_STORE')
    )
    expect(txErrors.length).toBeGreaterThan(0)
  })
})
