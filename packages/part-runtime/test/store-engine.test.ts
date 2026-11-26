import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry,
  type IPartPlugin,
  type IStoreEmitter
} from '../../part-host/src/index.ts'
import { reactTarget } from '../../part-plugin-react/src/index.ts'
import storeJotaiPlugin from '../../part-plugin-store-jotai/src/plugin.ts'
import {
  createJotaiPartStore,
  dispatchJotaiStore,
  patchJotaiStore,
  setJotaiField,
  subscribeJotaiSelector,
  toJotaiEffectHandle
} from '../../part-plugin-store-jotai/src/runtime.ts'
import storeZustandPlugin from '../../part-plugin-store-zustand/src/plugin.ts'
import {
  createZustandPartStore,
  dispatchZustandStore,
  patchZustandStore,
  setZustandField,
  subscribeZustandSelector,
  toZustandEffectHandle
} from '../../part-plugin-store-zustand/src/runtime.ts'
import {
  createExternalStoreHandle,
  patchExternalStore,
  setExternalField,
  Store,
  type IExternalStore,
  type IStatePatchOp,
  type IStoreAction
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Sample state shared across built-in, Zustand, Jotai, and external store parity tests. */
type ICounterState = {
  readonly count: number
  readonly label: string
  readonly items: readonly { readonly id: string; readonly name: string }[]
}

/** Shared initial state factory. */
function makeInitial(): ICounterState {
  return {
    count: 1,
    label: 'init',
    items: [
      { id: '1', name: 'One' },
      { id: '2', name: 'Two' }
    ]
  }
}

/** Shared reducer exercising `add` action across all store engines. */
function counterReducer(state: ICounterState, action: IStoreAction): ICounterState {
  if (action.type === 'add') {
    const by = (action.payload as { readonly by?: number } | undefined)?.by ?? 1
    return { ...state, count: state.count + by }
  }
  return state
}

/** Shared patch batch proving identical structural-sharing semantics across all store engines. */
const SHARED_PATCH: readonly IStatePatchOp[] = [
  { op: 'set', path: 'label', value: 'patched' },
  {
    op: 'insert',
    path: 'items',
    at: 'before',
    match: { id: '2' },
    value: { id: 'x', name: 'Mid' }
  },
  { op: 'move', path: 'items', match: { id: '2' }, at: 'start' }
]

/**
 * Creates a temp metadata project containing builtin, zustand, jotai, custom emit, and source
 * stores.
 */
function createStoreEngineProject(options?: {
  readonly conflictStore?: boolean
  readonly incompleteSource?: boolean
}): string {
  /** Temporary project root directory. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-store-engines-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'stores' }))
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { value: 'string' }, events: ['press'], container: true })\nexport function Box() { return null }\n`
  )
  writeFileSync(
    join(root, 'stores', 'builtin.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { label: 'a' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'zstore.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial', emit: 'zustand' })\nexport const initial = { label: 'z' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'jstore.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial', emit: 'jotai' })\nexport const initial = { label: 'j' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'cstore.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial', emit: 'mini-box' })\nexport const initial = { label: 'c' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'external.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ source: 'cartStore' })\nexport const cartStore = { getState: () => ({ label: 'ext' }), setState: () => {}, subscribe: () => () => {} }\n`
  )

  if (options?.conflictStore) {
    writeFileSync(
      join(root, 'stores', 'conflict.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial', emit: 'zustand', source: 'cartStore' })\nexport const initial = { x: 1 }\nexport const cartStore = { getState: () => ({ x: 1 }), setState: () => {}, subscribe: () => () => {} }\n`
    )
  }
  if (options?.incompleteSource) {
    writeFileSync(
      join(root, 'stores', 'broken-source.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ source: 'broken' })\nexport const broken = { getState: () => ({ x: 1 }) }\n`
    )
  }

  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'root',
        part: 'box',
        bind: { value: { store: 'external', select: 'label' } },
        children: [
          {
            id: 'z-node',
            part: 'box',
            bind: { value: { store: 'zstore', select: 'label' } },
            on: { press: { steps: [{ set: { store: 'zstore', select: 'label' }, value: 'z2' }] } }
          },
          {
            id: 'j-node',
            part: 'box',
            bind: { value: { store: 'jstore', select: 'label' } },
            on: { press: { steps: [{ set: { store: 'jstore', select: 'label' }, value: 'j2' }] } }
          },
          {
            id: 'c-node',
            part: 'box',
            bind: { value: { store: 'cstore', select: 'label' } },
            on: { press: { steps: [{ set: { store: 'cstore', select: 'label' }, value: 'c2' }] } }
          }
        ]
      }
    })
  )
  return root
}

/** Custom 3rd-party test store emitter proving `emit` pluggability without touching part-host. */
const miniBoxEmitter: IStoreEmitter = {
  name: 'mini-box',
  emitWiring(ctx): void {
    ctx.imports.add('./mini-box-lib.ts', 'createMiniBox')
    ctx.imports.add(`../stores/${ctx.unit.id}.ts`, `${ctx.config.initial} as initial_${ctx.sid}`)
    ctx.body.push(`export const store_${ctx.sid} = createMiniBox(initial_${ctx.sid})`)
  },
  emitSelect({ storeExpr, selectorExpr }): string {
    return `useMiniBox(${storeExpr}, ${selectorExpr})`
  },
  emitSetField({ storeExpr, field, valueExpr }): string {
    return `${storeExpr}.writeField(${JSON.stringify(field)}, ${valueExpr})`
  },
  emitGetState({ storeExpr }): string {
    return `${storeExpr}.read()`
  },
  emitSubscribe({ storeExpr, listenerExpr }): string {
    return `${storeExpr}.watch(${listenerExpr})`
  },
  emitEffectHandle({ storeExpr }): string {
    return `${storeExpr}.asHandle()`
  }
}

/** Returns a single-level unsubscribe callback removing `listener` from `set`. */
function detachSetListener(set: Set<() => void>, listener: () => void): () => void {
  return () => {
    set.delete(listener)
  }
}

/** Custom test store plugin bundling `miniBoxEmitter`. */
const miniBoxPlugin: IPartPlugin = {
  name: 'test-store-mini-box',
  storeEmitters: { 'mini-box': miniBoxEmitter }
}

describe('Pluggable store engines (builtin, zustand, jotai, custom emit, external source)', () => {
  it('delivers identical read, setField, patch, reducer dispatch, and selective subscription across builtin, zustand, and jotai', () => {
    // 1. Built-in Store
    /** Built-in store configured with reducer and dev action keys. */
    const builtin = new Store<ICounterState>(makeInitial(), {
      reducer: counterReducer,
      actions: { add: ['by'] }
    })
    builtin.setField('count', 5)
    builtin.dispatch({ type: 'add', payload: { by: 3 } })
    builtin.patch(SHARED_PATCH)

    // 2. Native Zustand store (zero built-in Store wrapper)
    /** Real zustand/vanilla store instance. */
    const zustand = createZustandPartStore<ICounterState>(makeInitial(), {
      reducer: counterReducer,
      actions: { add: ['by'] }
    })
    /** Selective Zustand subscriber watching only `label`. */
    const zLabelSpy = vi.fn()
    const offZ = subscribeZustandSelector(zustand, (s) => s.label, zLabelSpy)
    setZustandField(zustand, 'count', 5)
    dispatchZustandStore(zustand, { type: 'add', payload: { by: 3 } })
    expect(zLabelSpy).toHaveBeenCalledTimes(0)
    patchZustandStore(zustand, SHARED_PATCH)
    expect(zLabelSpy).toHaveBeenCalledTimes(1)
    expect(toZustandEffectHandle(zustand).get()).toEqual(builtin.get())
    offZ()

    // 3. Native Jotai store (zero built-in Store wrapper)
    /** Real jotai/vanilla atom-backed store instance. */
    const jotai = createJotaiPartStore<ICounterState>(makeInitial(), {
      reducer: counterReducer,
      actions: { add: ['by'] }
    })
    /** Selective Jotai subscriber watching only `label`. */
    const jLabelSpy = vi.fn()
    const offJ = subscribeJotaiSelector(jotai, (s) => s.label, jLabelSpy)
    setJotaiField(jotai, 'count', 5)
    dispatchJotaiStore(jotai, { type: 'add', payload: { by: 3 } })
    expect(jLabelSpy).toHaveBeenCalledTimes(0)
    patchJotaiStore(jotai, SHARED_PATCH)
    expect(jLabelSpy).toHaveBeenCalledTimes(1)
    expect(toJotaiEffectHandle(jotai).get()).toEqual(builtin.get())
    offJ()

    // Exact state parity across all three engines
    expect(zustand.getState()).toEqual(builtin.get())
    expect(jotai.get()).toEqual(builtin.get())
    expect(builtin.get()).toEqual({
      count: 8,
      label: 'patched',
      items: [
        { id: '2', name: 'Two' },
        { id: '1', name: 'One' },
        { id: 'x', name: 'Mid' }
      ]
    })

    // None of zustand/jotai stores is an instance of built-in Store
    expect(zustand instanceof Store).toBe(false)
    expect(jotai instanceof Store).toBe(false)
  })

  it('emits native library calls for zustand, jotai, custom emit, and direct source without wrapping them in Store', async () => {
    /** Temporary project root. */
    const root = createStoreEngineProject()
    /** Scanned project augmented with zustand, jotai, and custom test store plugins. */
    const project = await scanProject(root)
    /** Mutable plugin registry for test registration. */
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, storeZustandPlugin as unknown as IPartPlugin)
    registerPlugin(registry, storeJotaiPlugin as unknown as IPartPlugin)
    registerPlugin(registry, miniBoxPlugin)

    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
    /** Generated output directory. */
    const outDir = join(root, '.generated')
    /** Dependency graph used by codegen. */
    const graph = buildGraph(project)
    generate(project, graph, { outDir, dev: true }, reactTarget as never)

    /** Generated wiring module text. */
    const wiring = readFileSync(join(outDir, 'wiring.ts'), 'utf8')
    /** Generated home page text. */
    const page = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')

    // Native store creations (no `new Store(...)` wrapper around zustand, jotai, mini-box, or source)
    expect(wiring).toContain('export const store_builtin = new Store(initial_builtin)')
    expect(wiring).toContain('export const store_zstore = createZustandPartStore(initial_zstore)')
    expect(wiring).toContain('export const store_jstore = createJotaiPartStore(initial_jstore)')
    expect(wiring).toContain('export const store_cstore = createMiniBox(initial_cstore)')
    expect(wiring).toContain('export const store_external = source_external')
    expect(wiring).not.toContain('new Store(initial_zstore')
    expect(wiring).not.toContain('new Store(initial_jstore')
    expect(wiring).not.toContain('new Store(initial_cstore')
    expect(wiring).not.toContain('new Store(source_external')

    // Native page hooks & writes
    expect(page).toContain('useZustandPartStore(store_zstore')
    expect(page).toContain('useJotaiPartStore(store_jstore')
    expect(page).toContain('useMiniBox(store_cstore')
    expect(page).toContain('useExternalSelect(store_external')
  })

  it('propagates direct mutations on an external source store and supports handle setField/patch', () => {
    /** Plain external state owned outside Tianshu. */
    let raw = { label: 'outside', items: [{ id: 'a', qty: 1 }] }
    /** Registered listeners on the external store. */
    const listeners = new Set<() => void>()
    /** External store conforming to `IExternalStore`. */
    const external: IExternalStore<typeof raw> = {
      getState: () => raw,
      setState: (next) => {
        raw = typeof next === 'function' ? next(raw) : next
        for (const fn of listeners) fn()
      },
      subscribe: (fn) => {
        listeners.add(fn)
        return detachSetListener(listeners, fn)
      }
    }

    /** Subscriber spy simulating a bound UI component. */
    const subscriber = vi.fn()
    const off = external.subscribe(subscriber)

    try {
      // Direct external mutation notifies subscribers immediately.
      external.setState({ ...external.getState(), label: 'changed-externally' })
      expect(subscriber).toHaveBeenCalledTimes(1)
      expect(external.getState().label).toBe('changed-externally')

      // Runtime helper writes directly onto the external store without a Store wrapper.
      setExternalField(external, 'label', 'via-field')
      patchExternalStore(external, [
        { op: 'insert', path: 'items', at: 'end', value: { id: 'b', qty: 2 } }
      ])
      /** Effect handle bound to the external store. */
      const handle = createExternalStoreHandle(external)
      expect(handle.get()).toEqual({
        label: 'via-field',
        items: [
          { id: 'a', qty: 1 },
          { id: 'b', qty: 2 }
        ]
      })
      expect(subscriber).toHaveBeenCalledTimes(3)
    } finally {
      off()
    }
  })

  it('reports contract errors when emit and source coexist or when source export lacks required methods', async () => {
    /** Project with both `emit` and `source` on one store plus a broken `source` missing methods. */
    const root = createStoreEngineProject({ conflictStore: true, incompleteSource: true })
    /** Scanned project with plugins registered. */
    const project = await scanProject(root)
    /** Mutable registry. */
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, storeZustandPlugin as unknown as IPartPlugin)
    registerPlugin(registry, storeJotaiPlugin as unknown as IPartPlugin)
    registerPlugin(registry, miniBoxPlugin)

    /** Contract check error findings. */
    const errors = checkProject(project).filter((f) => f.level === 'error')
    expect(errors.some((f) => f.path.includes('conflict.ts') && f.message.includes('emit'))).toBe(
      true
    )
    expect(
      errors.some(
        (f) =>
          f.path.includes('broken-source.ts') &&
          f.message.includes('setState') &&
          f.message.includes('subscribe')
      )
    ).toBe(true)
  })
})
