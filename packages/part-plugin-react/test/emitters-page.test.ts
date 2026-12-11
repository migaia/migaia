/**
 * Page, form, field, hook, store and effect emission (`src/emitters/page.ts`, `form.ts`,
 * `field.ts`, `hooks.ts`, `store.ts`, `effects.ts`): page-store providers and mount effects,
 * forwardRef and unmemoized nodes, dev preview props, built-in form options, field value modes,
 * hook arguments, store options and effect store handles.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { IPartPlugin } from '@migaia/part-host'
import {
  createFixtureRoot,
  emitFixture,
  fakeStoreEmitter,
  nodeBlock,
  put,
  putPage,
  putUnit,
  removeFixtureRoots,
  type IEmittedFiles
} from './helpers/emitters-fixture.ts'

afterEach(() => {
  removeFixtureRoots()
})

/** Test plugin providing one plugin store engine. */
const STORE_PLUGIN: IPartPlugin = {
  name: 'emitters-page-probe',
  storeEmitters: { fakefull: fakeStoreEmitter('fakefull', true) }
}

/** Writes a part with declared `props` and `events` (TS object literal sources). */
function putDeclaredPart(
  root: string,
  id: string,
  component: string,
  props: string,
  events: string
): void {
  put(
    root,
    `parts/${id}/index.tsx`,
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', props: ${props}, events: ${events}, container: true })
export function ${component}(props: any) { return props.children ?? null }
`
  )
}

/** Writes parts, stores, effects, hook, model and messages used by the pages. */
function putPageUnits(root: string): void {
  putDeclaredPart(root, 'box', 'Box', `{ disabled: 'boolean', rows: 'any', label: 'string' }`, `[]`)
  putDeclaredPart(root, 'text-input', 'TextInput', `{ value: 'string' }`, `['change', 'blur']`)
  putDeclaredPart(root, 'check', 'Check', `{ checked: 'boolean' }`, `['change']`)
  putDeclaredPart(root, 'picker', 'Picker', `{ value: { type: 'number' } }`, `['blur']`)
  putUnit(
    root,
    'stores',
    'ui',
    'defineStore',
    `{ initial: 'initial', persist: { storage: 'local', version: 2 } }`,
    `export const initial = { on: true, profile: {} }`
  )
  putUnit(
    root,
    'stores',
    'counter',
    'defineStore',
    `{ initial: 'initial', persist: { storage: 'session', version: 1 }, reducer: 'reduce', actions: { inc: ['by'] } }`,
    `export const initial = { n: 0 }\nexport function reduce(s: any) { return s }`
  )
  putUnit(
    root,
    'stores',
    'acts',
    'defineStore',
    `{ initial: 'initial', actions: { reset: [] } }`,
    `export const initial = { n: 0 }`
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
    `export const extSource = { getState: () => ({}), setState: () => {}, subscribe: () => () => {} }`
  )
  putUnit(
    root,
    'stores',
    'plug',
    'defineStore',
    `{ initial: 'initial', emit: 'fakefull' }`,
    `export const initial = { v: 0 }`
  )
  putUnit(
    root,
    'effects',
    'mount-scoped',
    'defineEffect',
    `{ run: 'run', reads: ['page-state'], writes: ['ui', 'ext', 'plug', 'page-state'], resources: [], schedule: { mode: 'idle' } }`,
    `export async function run() {}`
  )
  putUnit(
    root,
    'effects',
    'mount-plain',
    'defineEffect',
    `{ run: 'run', reads: [], writes: [], resources: [] }`,
    `export async function run() {}`
  )
  putUnit(
    root,
    'hooks',
    'clock',
    'defineHook',
    `{ use: 'useClock', args: { ms: 'number' }, result: { now: 'number' } }`,
    `export function useClock() { return { now: 0 } }`
  )
  putUnit(
    root,
    'models',
    'profile',
    'defineModel',
    `{ fields: { name: { type: 'string' }, kind: { type: 'string' } } }`
  )
  putUnit(
    root,
    'messages',
    'common',
    'defineMessages',
    `{ defaultLocale: 'en', catalogs: 'catalogs' }`,
    `export const catalogs = { en: { hi: 'Hi' } }`
  )
}

/** Builds the page fixture and emits it, in dev mode when `dev` is true. */
async function emitPages(dev: boolean): Promise<IEmittedFiles> {
  /** Fixture project root. */
  const root = createFixtureRoot()
  putPageUnits(root)
  putPage(root, {
    id: 'scoped',
    route: '/scoped',
    onMount: 'mount-scoped',
    root: {
      id: 'scoped-root',
      part: 'box',
      children: [
        { id: 'ref-node', part: 'box', forwardRef: true },
        { id: 'loose', part: 'box', memo: false },
        {
          id: 'preview',
          part: 'box',
          states: { busy: { props: { disabled: true } }, idle: { props: {} } }
        },
        {
          id: 'hooked',
          part: 'box',
          hooks: [
            {
              use: 'clock',
              as: 'clockA',
              args: { ms: 10 },
              enabled: { store: 'ui', select: 'on' }
            },
            { use: 'clock', as: 'clockB', enabled: false },
            { use: 'clock', as: 'clockC' }
          ]
        },
        {
          id: 'profile-form',
          part: 'box',
          form: {
            model: 'profile',
            dependencies: { name: ['kind'] },
            leavePrompt: 'Leave?',
            values: { store: 'ui', select: 'profile' },
            discriminator: 'kind',
            branches: { a: ['name'] }
          },
          children: [
            { id: 'name-input', part: 'text-input', field: 'name' },
            { id: 'kind-check', part: 'check', field: 'kind' },
            { id: 'kind-pick', part: 'picker', field: 'kind' },
            {
              id: 'own-change',
              part: 'text-input',
              field: 'name',
              on: { change: { steps: [{ invalidate: ['x'] }] } }
            }
          ]
        }
      ]
    }
  })
  putPage(root, {
    id: 'plain',
    route: '/plain',
    onMount: 'mount-plain',
    root: { id: 'plain-root', part: 'box' }
  })
  return emitFixture(root, { dev, plugins: [STORE_PLUGIN] })
}

describe('page module emission', () => {
  it('provides page stores and passes them to a scoped mount effect', async () => {
    /** Generated `scoped` page module. */
    const source = (await emitPages(false)).file('pages/scoped.tsx')
    expect(source).toContain(
      'const pageStore_page_state = useStoreInstance(createStore_page_state)'
    )
    expect(source).toContain(
      "useEffect(() => { void run_mount_scoped(undefined, { 'page-state': pageStore_page_state }) }, [pageStore_page_state])"
    )
  })

  it('runs an unscoped mount effect once', async () => {
    /** Generated `plain` page module. */
    const source = (await emitPages(false)).file('pages/plain.tsx')
    expect(source).toContain('useEffect(() => { void run_mount_plain() }, [])')
  })

  it('forwards refs and skips memo when a node opts out', async () => {
    /** Generated `scoped` page module. */
    const source = (await emitPages(false)).file('pages/scoped.tsx')
    expect(source).toContain('const Node_ref_node = memo(forwardRef(function Node_ref_node(')
    expect(source).toContain('ref={ref as any}')
    expect(source).toMatch(/const Node_loose = function Node_loose\(/)
  })

  it('resolves dev preview state props and part preview capabilities', async () => {
    /** Generated dev `scoped` page module. */
    const source = (await emitPages(true)).file('pages/scoped.tsx')
    expect(source).toContain('const STATE_PROPS_preview = {"busy":{"disabled":true}} as const')
    expect(source).toContain('const PREVIEW_CAPS_preview = {"disabled":true,"rows":true} as const')
    expect(nodeBlock(source, 'preview')).toContain('resolvePreviewStateProps(')
    expect((await emitPages(false)).file('pages/scoped.tsx')).not.toContain('STATE_PROPS_preview')
  })
})

describe('hooks layer emission', () => {
  it('passes args merged with bound or literal enabled flags', async () => {
    /** Generated `hooked` node. */
    const code = nodeBlock((await emitPages(false)).file('pages/scoped.tsx'), 'hooked')
    expect(code).toMatch(
      /const hook_clockA = hookFn_clock\(\{ \.\.\.\{"ms":10\}, enabled: Boolean\(.+\) \}\)/
    )
    expect(code).toContain('const hook_clockB = hookFn_clock({ enabled: false })')
    expect(code).toContain('const hook_clockC = hookFn_clock()')
  })
})

describe('form and field emission', () => {
  it('emits the built-in form controller with i18n, dependencies, leave prompt and branches', async () => {
    /** Generated `profile-form` node. */
    const code = nodeBlock((await emitPages(false)).file('pages/scoped.tsx'), 'profile-form')
    expect(code).toMatch(
      /const \w+ = useFormModel\("profile", model_profile, \{ .*i18n, dependencies: \{"name":\["kind"\]\}, leavePrompt: "Leave\?" \}\)/
    )
    expect(code).toContain('discriminator: "kind", branches: {"a":["name"]}')
    expect(code).toMatch(/const formValues_profile_form = .+/)
    expect(code).toMatch(/useFormValues\(formScopeRef_profile_form, formValues_profile_form, \w+\)/)
  })

  it('binds text, checked and typed field values with change and blur handlers', async () => {
    /** Generated `scoped` page module. */
    const source = (await emitPages(false)).file('pages/scoped.tsx')
    /** Generated text input node. */
    const text = nodeBlock(source, 'name-input')
    expect(text).toMatch(/value=\{\w+\.displayValue\}/)
    expect(text).toMatch(/onChange=\{\w+\.onInputChange\}/)
    expect(text).toMatch(/onBlur=\{\w+\.onBlur\}/)
    /** Generated checkbox node. */
    const check = nodeBlock(source, 'kind-check')
    expect(check).toMatch(/checked=\{Boolean\(\w+\.value\)\}/)
    expect(check).toMatch(/onChange=\{\w+\.onValueChange\}/)
    expect(check).not.toContain('onBlur')
    /** Generated typed picker node. */
    const pick = nodeBlock(source, 'kind-pick')
    expect(pick).toMatch(/value=\{\w+\.value as any\}/)
    expect(pick).not.toContain('onChange=')
    expect(nodeBlock(source, 'own-change')).not.toContain('onInputChange')
  })
})

describe('store and effect wiring', () => {
  it('emits persistence, reducer and action options', async () => {
    /** Generated wiring module. */
    const wiring = (await emitPages(false)).file('wiring.ts')
    expect(wiring).toContain("{ storage: 'local', key: 'acme/emitters/ui', version: 2 }")
    expect(wiring).toContain(
      `{ persist: { storage: 'session', key: 'acme/emitters/counter', version: 1 }, reducer: reducer_counter, actions: {"inc":["by"]} }`
    )
    expect(wiring).toContain('{ actions: {"reset":[]} }')
  })

  it('hands effects plugin, scoped, external and built-in stores and waits for schedules', async () => {
    /** Generated wiring module. */
    const wiring = (await emitPages(false)).file('wiring.ts')
    expect(wiring).toContain("'page-state': scoped['page-state']")
    expect(wiring).toContain("'ui': store_ui")
    expect(wiring).toContain("'ext': createExternalStoreHandle(store_ext)")
    expect(wiring).toContain("'plug': fakefullHandle(store_plug)")
    expect(wiring).toContain('await waitSchedule({"mode":"idle"})')
  })
})
