/**
 * Event-chain emission (`src/emitters/events*.ts`): every step kind, control flow, store write
 * flavours (built-in, page-scoped, external `source`, plugin `emit` with and without optional
 * hooks), modifiers, gestures and observers, read back from the generated page module.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IPartPlugin } from '@migaia/part-host'
import {
  createFixtureRoot,
  emitFixture,
  fakeStoreEmitter,
  putPage,
  putPart,
  putUnit,
  nodeBlock,
  removeFixtureRoots
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Test plugin: plugin store emitters plus a layer that owns `custom*` steps and skips `skipMe`. */
const PROBE_PLUGIN: IPartPlugin = {
  name: 'emitters-probe',
  storeEmitters: {
    fakefull: fakeStoreEmitter('fakefull', true),
    fakelite: fakeStoreEmitter('fakelite', false)
  },
  layerEmitters: [
    {
      name: 'probe-steps',
      handlesEventChain: (chain) => chain.steps.some((step) => 'skipMe' in step),
      emitStep: (_ctx, _state, step) => {
        if ('customSync' in step) return 'customSync()'
        if ('customAwait' in step)
          return { expr: 'await customAwait()', awaited: true, producesValue: true }
        return undefined
      }
    }
  ]
}

/** Writes the stores, effects, resource, derive and messages the event pages reference. */
function putEventUnits(root: string): void {
  putPart(root, 'box', 'Box', ['advance', 'resize'])
  putUnit(
    root,
    'stores',
    'app-state',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { count: 0, name: '', result: null, progress: 0 }`
  )
  putUnit(
    root,
    'stores',
    'page-state',
    'defineStore',
    `{ initial: 'initial', scope: 'page' }`,
    `export const initial = { draft: '' }`
  )
  putUnit(
    root,
    'stores',
    'ext-state',
    'defineStore',
    `{ source: 'extSource' }`,
    `export const extSource = { getState: () => ({ v: 1 }), setState: () => {}, subscribe: () => () => {} }`
  )
  putUnit(
    root,
    'stores',
    'plug-full',
    'defineStore',
    `{ initial: 'initial', emit: 'fakefull' }`,
    `export const initial = { v: 0 }`
  )
  putUnit(
    root,
    'stores',
    'plug-lite',
    'defineStore',
    `{ initial: 'initial', emit: 'fakelite' }`,
    `export const initial = { v: 0 }`
  )
  putUnit(
    root,
    'stores',
    'reducer-state',
    'defineStore',
    `{ initial: 'initial', reducer: 'reduce', actions: { inc: ['by'] } }`,
    `export const initial = { n: 0 }\nexport function reduce(s: any) { return s }`
  )
  putUnit(
    root,
    'effects',
    'save',
    'defineEffect',
    `{ run: 'save', reads: [], writes: ['app-state'], resources: [] }`,
    `export async function save() { return { data: { name: 'x' } } }`
  )
  putUnit(
    root,
    'effects',
    'scoped-save',
    'defineEffect',
    `{ run: 'scopedSave', reads: ['page-state'], writes: ['page-state'], resources: [] }`,
    `export async function scopedSave() {}`
  )
  putUnit(
    root,
    'resources',
    'orders',
    'defineResource',
    `{ operations: { list: 'listOrders', remove: 'removeOrder' }, reads: ['list'] }`,
    `export async function listOrders() { return [] }\nexport async function removeOrder() {}`
  )
  putUnit(
    root,
    'derives',
    'total',
    'defineDerive',
    `{ reads: ['app-state.count'], compute: 'total' }`,
    `export function total(d: any) { return d }`
  )
  putUnit(
    root,
    'messages',
    'common',
    'defineMessages',
    `{ defaultLocale: 'en', catalogs: 'catalogs' }`,
    `export const catalogs = { en: { msg: 'Message' } }`
  )
}

/** One child node per event chain under test, so each handler can be asserted on its own. */
const EVENT_NODES: readonly Readonly<Record<string, unknown>>[] = [
  {
    id: 'effects',
    part: 'box',
    on: {
      click: [
        { effect: 'save' },
        {
          effect: 'save',
          args: { id: { $event: 'id' }, whole: { $event: true } },
          into: { store: 'app-state', select: 'result' },
          // oxlint-disable-next-line unicorn/no-thenable -- `then` is the step-chain field under test.
          then: [
            { set: { store: 'app-state', select: 'name' }, value: { $result: 'data.name' } },
            { set: { store: 'app-state', select: 'result' }, value: { $result: true } }
          ]
        },
        { effect: 'scoped-save', args: { row: { $item: true }, label: { $item: 'label' } } }
      ]
    }
  },
  {
    id: 'resources',
    part: 'box',
    on: {
      click: [
        { resource: 'orders.list', args: { page: 1 } },
        { resource: 'orders' },
        { invalidate: ['orders'] }
      ]
    }
  },
  {
    id: 'dialogs',
    part: 'box',
    on: {
      click: [
        {
          dialog: 'confirm',
          args: { a: 1 },
          title: 'Title',
          message: { $t: 'common:msg' },
          confirmLabel: 'Yes',
          cancelLabel: 'No'
        },
        { dialog: 'plain' }
      ]
    }
  },
  {
    id: 'patches',
    part: 'box',
    on: {
      click: [
        { patch: { store: 'app-state', ops: [{ op: 'replace', path: '/count', value: 1 }] } },
        { patch: { store: 'ext-state', ops: [] } },
        { patch: { store: 'plug-full', ops: [] } },
        { patch: { store: 'plug-lite', ops: [] } },
        { patch: { store: 'page-state', ops: [] } }
      ]
    }
  },
  {
    id: 'sets',
    part: 'box',
    on: {
      click: [
        { set: { store: 'ext-state', select: 'v' }, value: 2 },
        { set: { store: 'plug-full', select: 'v' }, value: { store: 'plug-full', select: 'v' } },
        { set: { store: 'plug-lite', select: 'v' }, value: { store: 'plug-lite', select: 'v' } },
        { set: { store: 'app-state', select: 'name' }, value: { store: 'ext-state', select: 'v' } },
        { set: { store: 'page-state', select: 'draft' }, value: { derive: 'total' } },
        {
          set: { store: 'app-state', select: 'name' },
          value: [{ store: 'app-state', select: 'name' }, null]
        }
      ]
    }
  },
  {
    id: 'browser',
    part: 'box',
    on: {
      click: [
        { locale: { $event: true } },
        { locale: 'zh' },
        { theme: 'dark' },
        { theme: { $event: 'theme' } },
        { title: 'Plain title' },
        { title: { $event: 'title' } },
        { clipboard: { read: true } },
        { clipboard: { write: 'copied' } },
        { clipboard: { write: { $event: 'text' } } },
        { scrollTo: { top: 0 } }
      ]
    }
  },
  {
    id: 'dispatches',
    part: 'box',
    on: {
      click: [
        { dispatch: { store: 'reducer-state', type: 'inc' }, payload: { by: 1 } },
        { dispatch: { store: 'reducer-state', type: 'reset' } },
        { dispatch: { store: 'plug-full', type: 'bump' }, payload: 3 },
        { dispatch: { store: 'page-state', type: 'clear' } }
      ]
    }
  },
  {
    id: 'downloads',
    part: 'box',
    on: {
      click: [
        { download: { filename: 'a.csv', url: '/export', mimeType: 'text/csv' } },
        {
          download: {
            filename: { $event: 'name' },
            url: { $event: 'url' },
            blob: { $event: 'blob' },
            data: { $event: 'data' },
            resource: 'orders.list',
            args: { q: 1 },
            onProgressStore: { store: 'app-state', select: 'progress' }
          }
        },
        { download: { filename: 'b.bin', resource: 'orders' } }
      ]
    }
  },
  {
    id: 'groups',
    part: 'box',
    on: {
      click: [
        { all: [{ effect: 'save' }, { resource: 'orders.list' }] },
        {
          transaction: {
            stores: ['app-state', 'page-state'],
            steps: [{ set: { store: 'page-state', select: 'draft' }, value: 'x' }]
          }
        }
      ]
    }
  },
  {
    id: 'control',
    part: 'box',
    on: {
      click: [
        {
          when: { $eq: [{ $event: 'kind' }, 'a'] },
          set: { store: 'app-state', select: 'name' },
          value: 'A',
          else: [{ set: { store: 'app-state', select: 'name' }, value: 'B' }]
        },
        {
          when: { $ne: [{ store: 'app-state', select: 'count' }, 0] },
          set: { store: 'app-state', select: 'count' },
          value: 0
        },
        {
          when: { $or: [{ derive: 'total' }, { $not: { store: 'plug-full', select: 'v' } }] },
          set: { store: 'app-state', select: 'count' },
          value: 1,
          else: []
        },
        {
          when: {
            $and: [
              { store: 'plug-lite', select: 'v' },
              { store: 'ext-state', select: 'v' }
            ]
          },
          set: { store: 'app-state', select: 'count' },
          value: 2
        },
        { schedule: 'idle', set: { store: 'app-state', select: 'count' }, value: 3 },
        { schedule: 'sync', set: { store: 'app-state', select: 'count' }, value: 4 },
        {
          set: { store: 'app-state', select: 'count' },
          value: 5,
          into: { store: 'app-state', select: 'result' }
        }
      ]
    }
  },
  {
    id: 'catches',
    part: 'box',
    on: {
      click: [
        {
          effect: 'save',
          catch: [
            { code: 'LOCKED', steps: [{ title: { $error: 'message' } }] },
            { code: 'GONE', steps: [{ title: { $error: 'code' } }] },
            {
              steps: [
                {
                  when: { $error: true },
                  set: { store: 'app-state', select: 'name' },
                  value: { $error: true }
                }
              ]
            }
          ]
        },
        { effect: 'save', catch: [{ code: 'ONLY', steps: [{ invalidate: ['x'] }] }] },
        { effect: 'save', catch: [{ steps: [{ invalidate: ['y'] }] }] },
        { invalidate: ['z'], catch: [] }
      ]
    }
  },
  {
    id: 'plugin-steps',
    part: 'box',
    on: {
      click: [
        { customSync: true },
        { customAwait: true, into: { store: 'app-state', select: 'name' } }
      ],
      dblclick: [{ skipMe: true }]
    }
  },
  {
    id: 'shorthand',
    part: 'box',
    on: { advance: 'save', 'keydown.native': [{ invalidate: ['k'] }] }
  }
]

/** Wraps every bare step array under `node.on` into an `{ steps }` chain. */
function withChains(node: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  /** Normalized event wiring by event name. */
  const on: Record<string, unknown> = {}
  for (const [event, wiring] of Object.entries(node.on as Readonly<Record<string, unknown>>))
    on[event] = Array.isArray(wiring) ? { steps: wiring } : wiring
  return { ...node, on }
}

/** Writes the event-chain page and returns the generated page module. */
async function emitEventsPage(): Promise<string> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putEventUnits(root)
  putPage(root, {
    id: 'events',
    route: '/events',
    root: { id: 'root', part: 'box', children: EVENT_NODES.map((node) => withChains(node)) }
  })
  /** Generated files. */
  const out = await emitFixture(root, { plugins: [PROBE_PLUGIN] })
  /** Generated page module. */
  const source = out.file('pages/events.tsx')
  return source
}

describe('event step emission', () => {
  it('emits effects with default detail, args, into/then results and scoped stores', async () => {
    /** Generated `effects` node. */
    const code = nodeBlock(await emitEventsPage(), 'effects')
    expect(code).toContain('const genRef_click = useRef(0)')
    expect(code).toContain('await run_save(detail);')
    expect(code).toContain(
      'const __res_0: unknown = await run_save({ "id": (detail as any)?.["id"], "whole": detail })'
    )
    expect(code).toContain("store_app_state.setField('result', __res_0)")
    expect(code).toContain(`store_app_state.setField('name', (__res_0 as any)?.["data"]?.["name"])`)
    expect(code).toContain(
      `await run_scoped_save({ "row": item, "label": (item as any)?.["label"] }, { 'page-state': store_page_state })`
    )
    expect(code).toContain('reportAppError(__unhandled, i18n)')
    expect(code).toContain('}, [store_page_state])')
  })

  it('emits resource calls with and without an operation, and tag invalidation', async () => {
    /** Generated `resources` node. */
    const code = nodeBlock(await emitEventsPage(), 'resources')
    expect(code).toContain('await (resource_orders as any)["list"]({ "page": 1 })')
    expect(code).toContain('await (resource_orders as any)[""]()')
    expect(code).toContain('invalidateResourceTags(["orders"])')
    expect(code).toContain('async (_detail?: unknown)')
  })

  it('emits dialog fields only when declared and lifts $t values into the component', async () => {
    /** Generated `dialogs` node. */
    const code = nodeBlock(await emitEventsPage(), 'dialogs')
    expect(code).toContain('const stepVal_0 = t("common:msg")')
    expect(code).toContain(
      'await openAppDialog({ dialog: "confirm", args: { "a": 1 }, title: "Title", message: stepVal_0, confirmLabel: "Yes", cancelLabel: "No" })'
    )
    expect(code).toContain('await openAppDialog({ dialog: "plain" })')
    expect(code).toContain('}, [stepVal_0])')
  })

  it('emits patches for built-in, external, full plugin, lite plugin and page stores', async () => {
    /** Generated `patches` node. */
    const code = nodeBlock(await emitEventsPage(), 'patches')
    expect(code).toContain(
      'store_app_state.patch([{ "op": "replace", "path": "/count", "value": 1 }] as any)'
    )
    expect(code).toContain('patchExternalStore(store_ext_state, [] as any)')
    expect(code).toContain('fakefullPatch(store_plug_full, [])')
    expect(code).toContain('(fakeliteHandle(store_plug_lite)).patch?.([] as any)')
    expect(code).toContain('store_page_state.patch([] as any)')
    expect(code).not.toContain('genRef_click')
  })

  it('emits set steps and live store reads for every store flavour', async () => {
    /** Generated `sets` node. */
    const code = nodeBlock(await emitEventsPage(), 'sets')
    expect(code).toContain("setExternalField(store_ext_state, 'v', 2)")
    expect(code).toContain(
      "fakefullSet(store_plug_full, 'v', (fakefullGetState(store_plug_full) as any).v)"
    )
    expect(code).toContain(
      "fakeliteSet(store_plug_lite, 'v', ((fakeliteHandle(store_plug_lite)).get() as any).v)"
    )
    expect(code).toContain(
      "store_app_state.setField('name', (store_ext_state.getState() as any).v)"
    )
    expect(code).toContain('const stepVal_0 = useDerive_total()')
    expect(code).toContain("store_page_state.setField('draft', stepVal_0)")
    expect(code).toContain(
      "store_app_state.setField('name', [(store_app_state.get() as any).name, null])"
    )
  })

  it('emits locale, theme, title, clipboard and scroll steps from literals and event values', async () => {
    /** Generated `browser` node. */
    const code = nodeBlock(await emitEventsPage(), 'browser')
    for (const fragment of [
      'i18n.setLocale(String(detail ?? ""))',
      'i18n.setLocale("zh")',
      'themeFeature.setTheme("dark")',
      'themeFeature.setTheme(String((detail as any)?.["theme"] ?? ""))',
      'setPageTitle("Plain title")',
      'setPageTitle(String((detail as any)?.["title"] ?? ""))',
      'await readClipboard()',
      'await copyClipboard("copied")',
      'await copyClipboard(String((detail as any)?.["text"] ?? ""))',
      'scrollWindow({ "top": 0 })'
    ])
      expect(code, fragment).toContain(fragment)
  })

  it('emits dispatch for reducer, plugin and page stores with and without payload', async () => {
    /** Generated `dispatches` node. */
    const code = nodeBlock(await emitEventsPage(), 'dispatches')
    expect(code).toContain('store_reducer_state.dispatch({ type: "inc", payload: { "by": 1 } })')
    expect(code).toContain('store_reducer_state.dispatch({ type: "reset" })')
    expect(code).toContain("fakefullDispatch(store_plug_full, 'bump', 3)")
    expect(code).toContain('store_page_state.dispatch({ type: "clear" })')
  })

  it('emits download options from literals, event values, resources and progress stores', async () => {
    /** Generated `downloads` node. */
    const code = nodeBlock(await emitEventsPage(), 'downloads')
    expect(code).toContain(
      'await downloadFeature.start({ filename: "a.csv", url: "/export", mimeType: "text/csv" })'
    )
    expect(code).toContain(`filename: String((detail as any)?.["name"] ?? 'download')`)
    expect(code).toContain(`url: String((detail as any)?.["url"] ?? '')`)
    expect(code).toContain('blob: ((detail as any)?.["blob"] as Blob)')
    expect(code).toContain('data: (detail as any)?.["data"]')
    expect(code).toContain('resource: () => (resource_orders as any)["list"]({ "q": 1 })')
    expect(code).toContain(
      "onProgress: (__dlProgress) => { store_app_state.setField('progress', __dlProgress.percent ?? 100) }"
    )
    expect(code).toContain(
      'await downloadFeature.start({ filename: "b.bin", resource: () => (resource_orders as any)[""]() })'
    )
  })

  it('emits parallel groups sharing an abort signal and multi-store transactions', async () => {
    /** Generated `groups` node. */
    const code = nodeBlock(await emitEventsPage(), 'groups')
    expect(code).toContain('const __allCtrl_0 = new AbortController()')
    expect(code).toContain('await run_save(detail, __allCtrl_0.signal)')
    expect(code).toContain('__allCtrl_0.abort(__branchErr); throw __branchErr')
    expect(code).toContain('finally { __allCtrl_0.abort() }')
    expect(code).toContain(
      `await runTransaction([store_app_state, store_page_state], async () => { store_page_state.setField('draft', "x") })`
    )
  })

  it('emits when/else branches, live conditions, schedules and into without a value', async () => {
    /** Generated `control` node. */
    const code = nodeBlock(await emitEventsPage(), 'control')
    expect(code).toContain(
      `if (((detail as any)?.["kind"] === "a")) { store_app_state.setField('name', "A") } else { store_app_state.setField('name', "B") }`
    )
    expect(code).toContain('if (((store_app_state.get() as any).count !== 0))')
    expect(code).toContain('const stepCond_0 = useDerive_total()')
    expect(code).toContain(
      "if ((stepCond_0 || !((fakefullGetState(store_plug_full) as any).v))) { store_app_state.setField('count', 1) };"
    )
    expect(code).toContain(
      'if ((((fakeliteHandle(store_plug_lite)).get() as any).v && (store_ext_state.getState() as any).v))'
    )
    expect(code).toContain('await waitSchedule("idle")')
    expect(code).not.toContain('waitSchedule("sync")')
    expect(code).toContain(
      "store_app_state.setField('count', 5); const __res_1: unknown = undefined; store_app_state.setField('result', __res_1)"
    )
  })

  it('emits coded catch dispatch, catch-all fallbacks and rethrow of unmatched errors', async () => {
    /** Generated `catches` node. */
    const code = nodeBlock(await emitEventsPage(), 'catches')
    expect(code).toContain('const __code_0 = (__err_0 as any)?.code')
    expect(code).toContain(
      `if (__code_0 === "LOCKED") { setPageTitle(String((__err_0 instanceof Error ? __err_0.message : String(__err_0 ?? '')) ?? "")) }`
    )
    expect(code).toContain(
      `else if (__code_0 === "GONE") { setPageTitle(String((__err_0 as any)?.["code"] ?? "")) }`
    )
    expect(code).toContain("else { if (__err_0) { store_app_state.setField('name', __err_0) } }")
    expect(code).toContain(
      'if (__code_1 === "ONLY") { invalidateResourceTags(["x"]) } else { throw __err_1 }'
    )
    expect(code).toContain('invalidateResourceTags(["y"]) }')
    expect(code).toContain(
      'try { invalidateResourceTags(["z"]) } catch (__err_3) { if (!mountedRef.current || genRef_click.current !== __gen) return; throw __err_3 }'
    )
  })

  it('lets plugin layers emit steps and claim whole event chains', async () => {
    /** Generated `plugin-steps` node. */
    const code = nodeBlock(await emitEventsPage(), 'plugin-steps')
    expect(code).toContain(
      "customSync(); const __res_0: unknown = await customAwait(); if (!mountedRef.current || genRef_click.current !== __gen) return; store_app_state.setField('name', __res_0)"
    )
    expect(code).not.toContain('onDoubleClick')
  })

  it('expands effect-id shorthands, custom events and native DOM suffixes', async () => {
    /** Generated `shorthand` node. */
    const code = nodeBlock(await emitEventsPage(), 'shorthand')
    expect(code).toContain('const onAdvance = useCallback(async (detail?: unknown)')
    expect(code).toContain('await run_save(detail)')
    expect(code).toContain('const onKeyDown = useCallback(async (_detail?: unknown)')
    expect(code).toContain('<Part_box onAdvance={onAdvance} onKeyDown={onKeyDown} />')
  })
})
