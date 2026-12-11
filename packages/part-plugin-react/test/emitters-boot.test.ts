/**
 * `boot.ts` store adapters (`src/emitters/boot.ts`): a boot mirror or hook store backed by a plugin
 * engine or an external `source` is wrapped with `createBootStoreHandle`, reusing one adapter per
 * store, while a built-in store is passed as is.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IPartPlugin } from '@migaia/part-host'
import {
  createFixtureRoot,
  emitFixture,
  fakeStoreEmitter,
  put,
  putPage,
  putPart,
  putUnit,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Test plugin with one plugin store engine lacking `emitSubscribe` and one providing it. */
const BOOT_PLUGIN: IPartPlugin = {
  name: 'emitters-boot-probe',
  storeEmitters: {
    plain: fakeStoreEmitter('plain', false),
    subscribing: {
      ...fakeStoreEmitter('subscribing', false),
      emitSubscribe: (args) => `subscribingListen(${args.storeExpr}, ${args.listenerExpr})`
    }
  }
}

/** Writes a project whose boot config mirrors into and hands over stores of every flavour. */
async function emitBoot(): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  put(
    root,
    'part.config.ts',
    `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({
  plugins: [],
  boot: {
    mirrors: [
      { resource: 'api.items', store: 'plug', field: 'items' },
      { resource: 'api.items', store: 'ext', field: 'items' }
    ],
    hooks: [{ helper: 'starter', run: 'start', stores: ['plug', 'ext', 'sub', 'ui'] }]
  }
})
`
  )
  putPart(root, 'box', 'Box')
  /** Initial state shared by every store with an `items` field. */
  const initial = `export const initial = { items: [] as unknown[] }`
  putUnit(root, 'stores', 'plug', 'defineStore', `{ initial: 'initial', emit: 'plain' }`, initial)
  putUnit(
    root,
    'stores',
    'sub',
    'defineStore',
    `{ initial: 'initial', emit: 'subscribing' }`,
    initial
  )
  putUnit(root, 'stores', 'ui', 'defineStore', `{ initial: 'initial' }`, initial)
  putUnit(
    root,
    'stores',
    'ext',
    'defineStore',
    `{ source: 'extSource' }`,
    `export const extSource = { getState: () => ({ items: [] }), setState: () => {}, subscribe: () => () => {} }`
  )
  putUnit(
    root,
    'resources',
    'api',
    'defineResource',
    `{ operations: { items: 'items' }, reads: ['items'] }`,
    `export async function items() { return [] }`
  )
  put(
    root,
    'helpers/starter.ts',
    `import { defineHelper } from '@migaia/part-host'\nexport default defineHelper()\nexport function start() {}\n`
  )
  putPage(root, { id: 'home', route: '/', root: { id: 'home-root', part: 'box' } })
  return (await emitFixture(root, { plugins: [BOOT_PLUGIN] })).file('boot.ts')
}

describe('boot store adapters', () => {
  it('adapts plugin and external stores once and passes built-in stores directly', async () => {
    /** Generated boot module. */
    const boot = await emitBoot()
    expect(boot).toContain(
      'const bootStore_plug = createBootStoreHandle(plainHandle(store_plug), (fn: () => void) => store_plug.subscribe(fn))'
    )
    expect(boot).toContain(
      'const bootStore_sub = createBootStoreHandle(subscribingHandle(store_sub), (fn: () => void) => subscribingListen(store_sub, fn))'
    )
    expect(boot).toContain(
      'const bootStore_ext = createBootStoreHandle(createExternalStoreHandle(store_ext), (fn: () => void) => store_ext.subscribe(fn))'
    )
    expect(boot.match(/const bootStore_plug = /g)).toHaveLength(1)
    expect(boot.match(/const bootStore_ext = /g)).toHaveLength(1)
    expect(boot).toContain('store_ui')
    expect(boot).not.toContain('bootStore_ui')
  })
})
