/** Requests overlap: work outside a transaction waits for a running transaction instead of failing. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogStore } from '../src/store.ts'

/** Store directory and store of one test. */
let dir: string
let store: CatalogStore

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'store-'))
  store = await CatalogStore.open(join(dir, 'catalog.sqlite'))
})

afterEach(async () => {
  await store.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('catalog store under overlapping work', () => {
  it('answers reads and writes that arrive during a transaction, after it commits', async () => {
    await store.kv.put('a/1', 'old')
    const held = Promise.withResolvers<void>()
    const entered = Promise.withResolvers<void>()
    const running = store.transaction(async (tx) => {
      await tx.put('a/1', 'new')
      entered.resolve()
      await held.promise
      await tx.put('a/2', 'second')
    })
    await entered.promise
    const reads = Promise.all([
      store.kv.json('a/1'),
      store.kv.scan('a/'),
      store.kv.bytes('missing'),
      store.kv.put('b/1', 'outside')
    ])
    held.resolve()
    await running
    const [one, all, none] = await reads
    expect(one).toBe('new')
    expect(all.map((entry) => entry.value)).toEqual(['new', 'second'])
    expect(none).toBeNull()
    expect(await store.kv.json('b/1')).toBe('outside')
  })

  it('keeps going after a transaction or a read failed', async () => {
    await expect(
      store.transaction(async () => {
        throw new Error('refused')
      })
    ).rejects.toThrow('refused')
    const results = await Promise.allSettled([
      store.transaction((tx) => tx.put('c', 1)),
      store.kv.put('d', 1n),
      store.kv.json('c'),
      store.transaction((tx) => tx.put('c', 2))
    ])
    expect(results.map((result) => result.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled'
    ])
    expect(await store.kv.json('c')).toBe(2)
  })
})
