/**
 * React codegen target composition: root wrappers from every plugin source are ordered by `order`,
 * deduplicated and stripped of dev-only ones in production; build enhancers may replace the
 * project; plugin layer emitters join without duplicating built-ins; an unknown router engine is a
 * coded error; the app-root wrapper leaves code it cannot parse untouched; and the `react-context`
 * emitter generates a native Provider and `useContext` field reads.
 */
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildGraph,
  HostErrorCode,
  registerPlugin,
  scanProject,
  type IAppRootWrapper,
  type IMutablePluginRegistry,
  type IPartPlugin,
  type IProject
} from '@migaia/part-host'
import { createReactTarget, DEFAULT_LAYER_EMITTERS, reactTarget } from '../src/target.ts'
import { wrapGeneratedAppRoot, type ILayerEmitter } from '../src/layer-emitter.ts'
import contextReactPlugin from '../src/context-react/plugin.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

/** Writes a one-page project with a cart store and a `react-context` context; returns its root. */
function seedProject(): string {
  /** Project root. */
  const root = makeTempProject(temps, 'part-react-codegen-')
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'codegen' }))
  writeFile(
    root,
    'stores/cart.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { total: 0, items: [{ name: 'a' }] }
export default defineStore({ initial: 'initial' })
`
  )
  writeFile(
    root,
    'contexts/shop.ts',
    `import { defineContext } from '@migaia/part-host'
export default defineContext({
  emit: 'react-context',
  fields: { total: { store: 'cart', select: 'total' }, first: { store: 'cart', select: 'items.0.name' } }
})
`
  )
  writeFile(
    root,
    'resources/rows.ts',
    `import { defineResource } from '@migaia/part-host'
export default defineResource({ operations: { list: 'listRows' }, reads: ['list'], emit: 'custom-res' })
export async function listRows(): Promise<string[]> { return [] }
`
  )
  writeFile(
    root,
    'parts/box.tsx',
    `import { definePart } from '@migaia/part-host'
export function Box(props: any) { return props.children ?? null }
export default definePart({ component: 'Box', container: true, props: { label: 'string' }, events: [] })
`
  )
  writeFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'page',
        part: 'box',
        context: 'shop',
        children: [
          { id: 'total', part: 'box', bind: { label: { context: 'shop', field: 'total' } } }
        ]
      }
    })
  )
  return root
}

/** Wrapper of `component` at `order`, optionally dev-only. */
function wrapper(component: string, order?: number, devOnly?: boolean): IAppRootWrapper {
  return {
    modulePath: '@demo/wrappers',
    component,
    ...(order === undefined ? {} : { order }),
    ...(devOnly === undefined ? {} : { devOnly })
  }
}

/** Test plugin contributing wrappers through every channel the target reads. */
const wrapperPlugin: IPartPlugin = {
  name: 'wrappers',
  appRootWrappers: [wrapper('Theme', 30), wrapper('Inspector', 5, true), wrapper('Theme', 30)],
  getAppRootWrappers: () => [wrapper('Query', 20), wrapper('DevPanel', 40, true), wrapper('Plain')],
  resourceEmitters: {
    'custom-res': {
      name: 'custom-res',
      emitWiring: () => undefined,
      emitRead: () => 'undefined',
      appRootWrappers: [wrapper('ResProvider', 25), wrapper('ResDev', 26, true)]
    }
  },
  formEmitters: {
    'custom-form': {
      name: 'custom-form',
      emitForm: () => undefined,
      appRootWrappers: [wrapper('FormProvider', 15), wrapper('FormDev', 16, true)]
    }
  }
}

/** Scans the seeded project and registers the react-context and wrapper plugins. */
async function loadProject(): Promise<IProject> {
  /** Scanned project. */
  const project = await scanProject(seedProject())
  /** Mutable registry. */
  const registry = project.pluginRegistry as IMutablePluginRegistry
  registerPlugin(registry, contextReactPlugin)
  registerPlugin(registry, wrapperPlugin)
  return project
}

/** Generated file whose path ends with `suffix`. */
function fileEnding(files: ReadonlyMap<string, string>, suffix: string): string {
  for (const [path, code] of files) if (path.endsWith(suffix)) return code
  throw new Error(`missing ${suffix}`)
}

/** Root wrapper component names in the order `app.tsx` imports them. */
function wrapperOrder(app: string): readonly string[] {
  return [...app.matchAll(/import \{ (\w+) as PluginRoot_/g)].map((m) => m[1])
}

describe('react codegen target', () => {
  it('orders and deduplicates root wrappers, keeping dev-only ones in dev builds', async () => {
    /** Project. */
    const project = await loadProject()
    /** Dev output. */
    const files = reactTarget.emit(project, buildGraph(project), { outDir: '/out', dev: true })
    expect(wrapperOrder(fileEnding(files, 'app.tsx'))).toEqual([
      'DevProblemReporter',
      'Inspector',
      'FormProvider',
      'FormDev',
      'Query',
      'ResProvider',
      'ResDev',
      'Theme',
      'DevPanel',
      'Plain'
    ])
  })

  it('strips dev-only wrappers from production builds', async () => {
    /** Project. */
    const project = await loadProject()
    /** Production output. */
    const files = reactTarget.emit(project, buildGraph(project), { outDir: '/out', dev: false })
    expect(wrapperOrder(fileEnding(files, 'app.tsx'))).toEqual([
      'FormProvider',
      'Query',
      'ResProvider',
      'Theme',
      'Plain'
    ])
    expect(fileEnding(files, 'graph.json').endsWith('\n')).toBe(true)
  })

  it('applies build enhancers and adds plugin and extra layer emitters once', async () => {
    /** Project. */
    const project = await loadProject()
    /** Layer emitter marking every node. */
    const marker: ILayerEmitter = {
      name: 'marker',
      emit: (_ctx, state) => {
        state.lines.push('  // marker layer')
      }
    }
    /** Plugin layer reusing a built-in name; the built-in wins. */
    const shadow: ILayerEmitter = {
      name: 'props',
      emit: (_ctx, state) => {
        state.lines.push('  // shadow layer')
      }
    }
    /** Enhancer passes. */
    const seen: string[] = []
    registerPlugin(project.pluginRegistry as IMutablePluginRegistry, {
      name: 'enhancers',
      layerEmitters: [shadow],
      enhancers: [
        { name: 'keep', beforeEmit: () => void seen.push('keep') },
        {
          name: 'replace',
          beforeEmit: (current) => {
            seen.push('replace')
            return { ...current, config: { ...current.config, router: undefined } }
          }
        },
        { name: 'inert' }
      ]
    })
    /** Output with an extra emitter. */
    const files = createReactTarget([marker]).emit(project, buildGraph(project), {
      outDir: '/out',
      dev: true
    })
    /** Home page module. */
    const page = fileEnding(files, join('pages', 'home.tsx'))
    expect(seen).toEqual(['keep', 'replace'])
    expect(page).toContain('// marker layer')
    expect(page).not.toContain('// shadow layer')
    expect(DEFAULT_LAYER_EMITTERS.map((e) => e.name)).toContain('props')
  })

  it('rejects an unknown router engine with a coded host error', async () => {
    /** Project. */
    const project = await loadProject()
    /** Project naming a router no plugin provides. */
    const routed: IProject = { ...project, config: { ...project.config, router: 'nowhere' } }
    /** Captured error. */
    let caught: unknown
    try {
      reactTarget.emit(routed, buildGraph(routed), { outDir: '/out', dev: true })
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({ code: HostErrorCode.UNKNOWN_PLUGIN_EXTENSION })
    expect(String((caught as Error).message)).toContain('nowhere')
  })

  it('emits app entries through a registered router engine', async () => {
    /** Project. */
    const project = await loadProject()
    /** Router app emitter. */
    const emitApp = vi.fn(() => '// routed app\n')
    registerPlugin(project.pluginRegistry as IMutablePluginRegistry, {
      name: 'router-test',
      routerEmitters: { mini: { name: 'mini', emitApp } }
    })
    /** Project routed by `mini`. */
    const routed: IProject = { ...project, config: { ...project.config, router: 'mini' } }
    /** Output. */
    const files = reactTarget.emit(routed, buildGraph(routed), { outDir: '/out', dev: true })
    expect(fileEnding(files, 'app.tsx')).toBe('// routed app\n')
    expect(emitApp).toHaveBeenCalledTimes(1)
  })
})

describe('react-context emitter', () => {
  it('generates a native context, a memoized Provider value and useContext field reads', async () => {
    /** Project. */
    const project = await loadProject()
    /** Output. */
    const files = reactTarget.emit(project, buildGraph(project), { outDir: '/out', dev: true })
    /** Wiring module. */
    const wiring = fileEnding(files, 'wiring.ts')
    expect(wiring).toContain(
      `export type IContext_shop = { readonly "total": IState_cart["total"]; readonly "first": IState_cart["items"][number]["name"] }`
    )
    expect(wiring).toContain(
      'export const context_shop = createReactContext<IContext_shop>("shop")'
    )
    /** Home page module. */
    const page = fileEnding(files, join('pages', 'home.tsx'))
    expect(page).toContain(
      'const ctxValue_shop = useMemo(() => ({ "total": ctx_shop_total, "first": ctx_shop_first }), [ctx_shop_total, ctx_shop_first])'
    )
    expect(page).toContain('<context_shop.Context.Provider value={ctxValue_shop}>')
    expect(page).toContain('useReactContextField(context_shop, "total")')
    expect(page).toContain("from '@migaia/part-plugin-react/context-react'")
  })
})

describe('wrapGeneratedAppRoot', () => {
  /** Two wrappers, one with static props. */
  const wrappers: readonly IAppRootWrapper[] = [
    { modulePath: '@demo/a', component: 'Outer', propsExpr: 'tone="dark"' },
    { modulePath: '@demo/b', component: 'Inner' }
  ]

  it('wraps the top-level return of App outermost-first', () => {
    /** Generated app. */
    const code = '// header\nexport function App() {\n  return (\n    <Page />\n  )\n}\n'
    /** Wrapped app. */
    const out = wrapGeneratedAppRoot(code, '/out/app.tsx', wrappers)
    expect(out).toContain("import { Outer as PluginRoot_0_Outer } from '@demo/a'")
    expect(out).toContain(
      '  return (\n    <PluginRoot_0_Outer tone="dark"><PluginRoot_1_Inner><Page /></PluginRoot_1_Inner></PluginRoot_0_Outer>\n  )\n}\n'
    )
  })

  it('wraps an unparenthesized return and code without a header line break', () => {
    /** One-line header-less app. */
    const bare = 'export function App() {\n  return <Page />\n}\n'
    expect(wrapGeneratedAppRoot(bare.replace('\n', ' '), '/out/app.tsx', [])).toBe(
      bare.replace('\n', ' ')
    )
    /** Wrapped app. */
    const out = wrapGeneratedAppRoot(bare, '/out/app.tsx', wrappers.slice(1))
    expect(out).toContain('<PluginRoot_0_Inner><Page /></PluginRoot_0_Inner>')
    /** App without any line break. */
    const flat = 'const x = 1'
    expect(wrapGeneratedAppRoot(flat, '/out/app.tsx', wrappers.slice(1))).toBe(
      "import { Inner as PluginRoot_0_Inner } from '@demo/b'\nconst x = 1"
    )
  })

  it('only adds imports when App, its return or its closing brace cannot be found', () => {
    /** Wrapper list. */
    const one = wrappers.slice(1)
    /** Import line added in each case. */
    const imported = "import { Inner as PluginRoot_0_Inner } from '@demo/b'\n"
    /** No App. */
    const noApp = '// h\nexport function Other() {}\n'
    expect(wrapGeneratedAppRoot(noApp, '/out/app.tsx', one)).toBe(
      `// h\n${imported}export function Other() {}\n`
    )
    /** App without top-level return. */
    const noReturn = '// h\nexport function App() {\n    return null\n}\n'
    expect(wrapGeneratedAppRoot(noReturn, '/out/app.tsx', one)).toBe(
      `// h\n${imported}export function App() {\n    return null\n}\n`
    )
    /** App without a column-0 closing brace. */
    const noClose = '// h\nexport function App() {\n  return <Page />'
    expect(wrapGeneratedAppRoot(noClose, '/out/app.tsx', one)).toBe(
      `// h\n${imported}export function App() {\n  return <Page />`
    )
  })
})
