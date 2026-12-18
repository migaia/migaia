/**
 * `wiring.ts` emission (`src/emitters/wiring.ts`, `derive.ts`, `resource.ts`): first-reference unit
 * order, the http Feature switch, dev i18n hot-reload code, derive variants, resource read/write
 * objects with pagination and tags, plugin resource engines, models, and error raisers.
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
  removeFixtureRoots,
  type IEmittedFiles
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Test plugin: an http Feature, a plugin store, resource engines and a form wiring hook. */
const WIRING_PLUGIN: IPartPlugin = {
  name: 'emitters-wiring-probe',
  httpFeatures: {
    probe: { name: 'probe', modulePath: '/virtual/http.ts', exportName: 'probeHttp' }
  },
  storeEmitters: { fakefull: fakeStoreEmitter('fakefull', true) },
  resourceEmitters: {
    exporting: {
      name: 'exporting',
      emitWiring: (ctx) => {
        ctx.body.push(`export const resource_${ctx.rid} = exportingEngine()`)
      },
      emitRead: () => 'exportingRead()'
    },
    silent: {
      name: 'silent',
      emitWiring: (ctx) => {
        ctx.body.push(`const resource_${ctx.rid} = silentEngine()`)
      },
      emitRead: () => 'silentRead()'
    }
  },
  formEmitters: {
    probe: {
      name: 'probe',
      emitWiring: (ctx) => {
        ctx.body.push(`// form wiring for ${ctx.mid}`)
      },
      emitForm: () => {}
    }
  }
}

/** Writes stores of every flavour used by derives and resources. */
function putStores(root: string): void {
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial' }`,
    `export const initial = { count: 0, q: '', dirty: false, rows: [] }`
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
    'ext',
    'defineStore',
    `{ source: 'extSource' }`,
    `export const extSource = { getState: () => ({ q: '' }), setState: () => {}, subscribe: () => () => {} }`
  )
  putUnit(
    root,
    'stores',
    'plug',
    'defineStore',
    `{ initial: 'initial', emit: 'fakefull' }`,
    `export const initial = { v: 0 }`
  )
}

/** Writes one derive `derives/<id>.ts` with `config` and a `compute` export. */
function putDerive(root: string, id: string, config: string): void {
  putUnit(
    root,
    'derives',
    id,
    'defineDerive',
    config,
    `export function compute(d: any) { return d }`
  )
}

/** Writes derives covering memo, cache, async, async+cache, incremental and scheduled variants. */
function putDerives(root: string): void {
  putDerive(
    root,
    'plain',
    `{ reads: ['ui.count', 'ui.q', 'page-state.draft'], compute: 'compute' }`
  )
  putDerive(root, 'whole', `{ reads: ['ui', 'ext.q', 'plug.v', 'page-state'], compute: 'compute' }`)
  putDerive(
    root,
    'cached',
    `{ reads: ['ui.count'], compute: 'compute', cache: { key: 'k', ttl: 50 } }`
  )
  putDerive(root, 'cached-bare', `{ reads: ['ui.count'], compute: 'compute', cache: {} }`)
  putDerive(root, 'remote', `{ reads: ['ui.q'], compute: 'compute', async: true }`)
  putDerive(
    root,
    'remote-cached',
    `{ reads: ['ui.q'], compute: 'compute', async: true, cache: { key: 'r', ttl: 10 } }`
  )
  putDerive(
    root,
    'remote-cached-bare',
    `{ reads: ['ui.q'], compute: 'compute', async: true, cache: {} }`
  )
  putDerive(root, 'grow', `{ reads: ['ui.rows'], compute: 'compute', incremental: true }`)
  putDerive(
    root,
    'chunked',
    `{ reads: ['ui.rows'], compute: 'compute', schedule: { mode: 'idle', chunk: 10 } }`
  )
}

/** Writes resources covering pagination, tags, invalidation and plugin engines. */
function putResources(root: string): void {
  /** Shared operation exports of every resource module. */
  const ops = `export async function list() { return [] }\nexport async function save() {}\nexport async function drop() {}\nexport async function stop() {}`
  putUnit(
    root,
    'resources',
    'orders',
    'defineResource',
    `{ operations: { list: 'list', save: 'save', drop: 'drop' }, reads: ['list'], invalidates: { save: ['list'] }, tags: { list: ['orders'] }, invalidatesTags: { save: ['stats'], drop: [] }, paginate: { defaultSize: 20, resetPageOn: ['ui.q', 'ext.q', 'ext', 'page-state.draft'] } }`,
    ops
  )
  putUnit(
    root,
    'resources',
    'notes',
    'defineResource',
    `{ operations: { list: 'list', abort: 'stop', setPage: 'list', setPageSize: 'list' }, reads: ['list'], tags: { list: [] }, paginate: { resetPageOn: ['page-state.draft'] } }`,
    ops
  )
  putUnit(
    root,
    'resources',
    'plain',
    'defineResource',
    `{ operations: { save: 'save' }, paginate: {} }`,
    ops
  )
  putUnit(
    root,
    'resources',
    'engine',
    'defineResource',
    `{ operations: { list: 'list' }, reads: ['list'], emit: 'exporting' }`,
    ops
  )
  putUnit(
    root,
    'resources',
    'quiet',
    'defineResource',
    `{ operations: { list: 'list' }, reads: ['list'], emit: 'silent' }`,
    ops
  )
}

/** Writes models, error catalogs, effects and messages. */
function putOtherUnits(root: string): void {
  putUnit(
    root,
    'models',
    'profile',
    'defineModel',
    `{ fields: { name: { type: 'string', validator: 'checkName', format: 'fmtName', parse: 'parseName' }, age: { type: 'number' } }, validate: 'checkAll', schema: 'profileSchema', dependencies: { name: ['age'] } }`,
    `export const checkName = () => undefined\nexport const fmtName = String\nexport const parseName = String\nexport const checkAll = () => undefined\nexport const profileSchema = {}`
  )
  putUnit(root, 'models', 'bare', 'defineModel', `{ fields: { x: { type: 'string' } } }`)
  putUnit(
    root,
    'errors',
    'app-errors',
    'defineErrors',
    `{ source: 'acme.app', codes: { LOCKED: { message: 'Locked', severity: 'error' } } }`
  )
  for (const id of ['boot', 'submit', 'gate', 'leave']) {
    putUnit(
      root,
      'effects',
      id,
      'defineEffect',
      `{ run: 'run', reads: ['ui'], writes: [], resources: ['orders'] }`,
      `export async function run() {}`
    )
  }
  putUnit(
    root,
    'messages',
    'common',
    'defineMessages',
    `{ defaultLocale: 'zh', catalogs: 'catalogs' }`,
    `export const catalogs = { zh: { hi: '你好' } }`
  )
  putUnit(
    root,
    'messages',
    'extra',
    'defineMessages',
    `{ defaultLocale: 'en', catalogs: 'extraCatalogs' }`,
    `export const extraCatalogs = { en: { hi: 'Hi' } }`
  )
}

/** Builds the full wiring fixture project and returns its root. */
function createWiringProject(http: string | undefined): string {
  /** Fixture project root. */
  const root = createFixtureRoot()
  if (http !== undefined) {
    put(
      root,
      'part.config.ts',
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [], http: '${http}' })\n`
    )
  }
  putPart(root, 'box', 'Box')
  putStores(root)
  putDerives(root)
  putResources(root)
  putOtherUnits(root)
  putUnit(
    root,
    'rules',
    'map-look',
    'defineRules',
    `{ title: 'Map', rules: { camera: { distance: { title: 'Distance', value: 220 } } } }`
  )
  putUnit(
    root,
    'rules',
    'unbound',
    'defineRules',
    `{ title: 'Unbound', rules: { size: { title: 'Size', value: 1 } } }`
  )
  putPage(root, {
    id: 'home',
    route: '/',
    onMount: 'boot',
    loader: 'orders.list',
    action: 'submit',
    guard: 'gate',
    leaveGuard: 'ui.dirty',
    root: {
      id: 'root',
      part: 'box',
      props: { title: { $t: 'extra:hi' }, nested: [{ label: { $t: 'hi' } }] },
      bind: { label: { derive: 'plain' } }
    }
  })
  putPage(root, {
    id: 'other',
    route: '/other',
    leaveGuard: 'leave',
    root: {
      id: 'other-root',
      part: 'box',
      bind: { value: { derive: 'whole' }, label: { rules: 'map-look', select: 'camera.distance' } }
    }
  })
  return root
}

/** Emits the wiring fixture and returns the generated files. */
async function emitWiringProject(
  options: { readonly dev?: boolean; readonly http?: string } = {}
): Promise<IEmittedFiles> {
  return emitFixture(createWiringProject(options.http), {
    dev: options.dev,
    plugins: [WIRING_PLUGIN]
  })
}

describe('wiring unit order and project switches', () => {
  it('orders units by first page reference before the remaining units', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    // `other` reaches `whole` (and with it `ext`/`plug`) only on the second page; `plain` is bound
    // on the first page, so it is emitted first.
    expect(wiring.indexOf('export function useDerive_plain(')).toBeLessThan(
      wiring.indexOf('export function useDerive_whole(')
    )
    expect(wiring.indexOf('export function useDerive_whole(')).toBeLessThan(
      wiring.indexOf('export function useDerive_cached(')
    )
    expect(wiring.indexOf('export const resource_orders')).toBeLessThan(
      wiring.indexOf('export const resource_notes')
    )
    expect(wiring).not.toContain('setHttpFeature')
  })

  it('switches the http Feature when the project names a registered one', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject({ http: 'probe' })).file('wiring.ts')
    expect(wiring).toContain('// http feature\nsetHttpFeature(activeHttpFeature)')
    expect(wiring).toContain('probeHttp as activeHttpFeature')
  })

  it('keeps fetch and unknown http names on the default feature', async () => {
    expect((await emitWiringProject({ http: 'fetch' })).file('wiring.ts')).not.toContain(
      'setHttpFeature'
    )
    expect((await emitWiringProject({ http: 'missing' })).file('wiring.ts')).not.toContain(
      'setHttpFeature'
    )
  })

  it('creates the i18n runtime and, in dev, keeps the locale and accepts catalog updates', async () => {
    /** Production wiring module. */
    const prod = (await emitWiringProject()).file('wiring.ts')
    expect(prod).toMatch(
      /export const i18n = new I18nRuntime\("(zh|en)", \{ "(common|extra)": messages_\w+, "(common|extra)": messages_\w+ \}, \{ persistKey: "tianshu:locale" \}\)/
    )
    expect(prod).not.toContain('import.meta.hot')
    /** Dev wiring module. */
    const dev = (await emitWiringProject({ dev: true })).file('wiring.ts')
    expect(dev).toContain('const __savedLocale = __hmrHot.data?.__partomI18nLocale')
    expect(dev).toContain(
      '__hmrHot.dispose((data) => { data.__partomI18nLocale = i18n.getLocale() })'
    )
    expect(dev).toContain('import.meta.hot.accept("../messages/common.ts"')
    expect(dev).toContain(
      'i18n.replaceNamespaceCatalog("extra", next as Record<string, Record<string, string>>)'
    )
    expect(dev).toContain('const next = mod?.["extraCatalogs"]')
  })
})

describe('derive wiring', () => {
  it('emits shared memo derives with field selectors and page-scoped store hooks', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain('const sharedDerive_plain = new SharedDeriveResult()')
    expect(wiring).toContain('const ctxStore_page_state = useStore_page_state()')
    expect(wiring).toContain(
      'return useMemo(() => (params === undefined ? sharedDerive_plain.read([read_ui_count, read_ui_q, read_page_state_draft], { "ui": { "count": read_ui_count, "q": read_ui_q }, "page-state": { "draft": read_page_state_draft } }, compute_plain as any) : (compute_plain as any)('
    )
    expect(wiring).toMatch(/const read_ui_count = useSelect\(store_ui, \w+\)/)
  })

  it('reads whole stores through the identity selector, external and plugin selects', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain('const selectIdentity = <T,>(state: T): T => state')
    expect(wiring).toContain('const read_ui = useSelect(store_ui, selectIdentity)')
    expect(wiring).toMatch(/const read_ext_q = useExternalSelect\(store_ext, \w+\)/)
    expect(wiring).toMatch(/const read_plug_v = fakefullSelect\(store_plug, \w+\)/)
    expect(wiring).toContain(
      'const read_page_state = useSelect(ctxStore_page_state, selectIdentity)'
    )
    expect(wiring).toContain(
      '{ "ui": read_ui, "ext": { "q": read_ext_q }, "plug": { "v": read_plug_v }, "page-state": read_page_state }'
    )
  })

  it('emits cached derives with and without a key and ttl', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain('const deriveCache_cached = new DeriveCache()')
    expect(wiring).toContain(
      'return useMemo(() => evalCachedDerive(deriveCache_cached, "k", 50, { "ui": { "count": read_ui_count } }, params, compute_cached as any), [read_ui_count, params])'
    )
    expect(wiring).toContain('evalCachedDerive(deriveCache_cached_bare, undefined, undefined,')
  })

  it('emits async derives with abort signals, optionally cached', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain(
      'return useAsyncDerive((signal) => (compute_remote as any)({ "ui": { "q": read_ui_q } }, { signal, params }), [read_ui_q, params])'
    )
    expect(wiring).toContain('const cacheKey = buildDeriveCacheKey("r", depsObj, params)')
    expect(wiring).toContain(
      'return useAsyncDerive((signal) => (compute_remote_cached as any)(depsObj, { signal, params }), [read_ui_q, params], { store: deriveCache_remote_cached, key: cacheKey, ttl: 10 })'
    )
    expect(wiring).toContain('buildDeriveCacheKey(undefined, depsObj, params)')
    expect(wiring).toContain('key: cacheKey, ttl: undefined })')
  })

  it('emits incremental and scheduled derives through useIncrementalDerive', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain(
      'return useIncrementalDerive({ "ui": { "rows": read_ui_rows } }, [read_ui_rows, params], compute_grow as any)'
    )
    expect(wiring).toContain(
      'return useIncrementalDerive({ "ui": { "rows": read_ui_rows } }, [read_ui_rows, params], (inp, _prev, _changed, sctx) => (compute_chunked as any)(inp, params ?? sctx), {"mode":"idle","chunk":10})'
    )
  })
})

describe('resource wiring', () => {
  it('emits paginated reads with tags, reset watchers and write invalidation', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain(
      'export const pageCtrl_orders = new PaginationController({ defaultSize: 20 })'
    )
    expect(wiring).toContain(
      'pageCtrl_orders.bindResetWatchers([{ getValue: () => (store_ui.get() as any)?.["q"], subscribe: store_ui.subscribe }, { getValue: () => (store_ext.getState() as any)?.["q"], subscribe: store_ext.subscribe }, { getValue: () => store_ext.getState(), subscribe: store_ext.subscribe }])'
    )
    expect(wiring).toContain(
      "export const read_orders_list = new ResourceRead('orders.list', (opCtx) => callReadOp(op_orders_list, opCtx), pageCtrl_orders)"
    )
    expect(wiring).toContain('registerResourceTags(read_orders_list, ["orders"])')
    expect(wiring).toContain(
      'save: async (args?: unknown) => { const result = await runResourceWrite([read_orders_list], op_orders_save, args); void read_orders_list.refetch(); invalidateResourceTags(["stats"]); return result }'
    )
    expect(wiring).toContain(
      'drop: (args?: unknown) => runResourceWrite([read_orders_list], op_orders_drop, args)'
    )
    expect(wiring).toContain('abort: async () => { read_orders_list.abort() }')
    expect(wiring).toContain('setPage: (index: number) => { pageCtrl_orders.setPage(index) }')
    expect(wiring).toContain('setPageSize: (size: number) => { pageCtrl_orders.setPageSize(size) }')
  })

  it('keeps declared abort and paging operations and skips non-app reset stores', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain('export const pageCtrl_notes = new PaginationController()')
    expect(wiring).not.toContain('pageCtrl_notes.bindResetWatchers')
    expect(wiring).not.toContain('registerResourceTags(read_notes_list')
    /** Generated notes resource object. */
    const notes = wiring.slice(wiring.indexOf('export const resource_notes'))
    expect(notes.split('\n')[0]).not.toContain('abort: async')
    expect(notes.split('\n')[0]).not.toContain('pageCtrl_notes.setPage(')
    expect(wiring).toContain(
      'export const resource_plain = { save: (args?: unknown) => runResourceWrite([], op_plain_save, args), setPage:'
    )
  })

  it('re-exports plugin engine resources only when the engine did not export them', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain('export const resource_engine = exportingEngine()')
    expect(wiring).not.toContain('export { resource_engine }')
    expect(wiring).toContain('const resource_quiet = silentEngine()\nexport { resource_quiet }')
  })
})

describe('model and error wiring', () => {
  it('emits form factories with field hooks, form validator, schema and dependencies', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain(
      'export const modelOptions_profile = { fieldValidators: { "name": validateField_profile_name }, fieldFormatters: { "name": formatField_profile_name }, fieldParsers: { "name": parseField_profile_name }, formValidator: validateForm_profile, schema: schemaModel_profile, dependencies: {"name":["age"]} } as const'
    )
    expect(wiring).toContain('export const modelOptions_bare = {  } as const')
    expect(wiring).toContain(
      'return new FormRuntime<T>("profile", model_profile, { ...modelOptions_profile, ...options } as any)'
    )
    expect(wiring).toContain('// form wiring for profile')
  })

  it('emits error raisers and merges them for effects', async () => {
    /** Generated wiring module. */
    const wiring = (await emitWiringProject()).file('wiring.ts')
    expect(wiring).toContain(
      'export const raise_app_errors = createErrorRaiser("acme.app", {"LOCKED":{"message":"Locked","severity":"error"}} as const)'
    )
    expect(wiring).toContain(
      'const raiseAppError = createMergedErrorRaiser([{ source: "acme.app", codes: {"LOCKED":{"message":"Locked","severity":"error"}} }])'
    )
  })

  it('hands a bound rule to the node as a constant', async () => {
    /** Generated files of a project whose box reads one rule. */
    const { file } = await emitWiringProject()
    expect(file('wiring.ts')).toContain(
      'export const rules_map_look = {"camera":{"distance":220}} as const'
    )
    expect(file('pages/other.tsx')).toContain('rules_map_look["camera"]["distance"]')
    expect(file('wiring.ts')).not.toContain('rules_unbound')
  })
})
