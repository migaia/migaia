/**
 * Shell plugin codegen: the app gets the error outlet and dialog host as root providers with the
 * `pluginOptions.shell` props, and a node `boundary` layer wraps the node in `ShellErrorBoundary`
 * with its fallback texts (literal or `$t`) and `resetKeys` built from bindings, store reads and
 * literal entries.
 */
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry,
  type IProject
} from '@migaia/part-host'
import { reactTarget } from '../src/target.ts'
import shellPlugin, { boundaryLayerEmitter } from '../src/shell/plugin.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

/** Writes a project whose page nodes declare boundaries; `config` becomes `part.config.ts`. */
function seedProject(config?: string): string {
  /** Project root. */
  const root = makeTempProject(temps, 'part-shell-plugin-')
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'shell' }))
  if (config !== undefined) writeFile(root, 'part.config.ts', config)
  writeFile(
    root,
    'stores/cart.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { total: 0 }
export default defineStore({ initial: 'initial' })
`
  )
  writeFile(
    root,
    'parts/box.tsx',
    `import { definePart } from '@migaia/part-host'
export function Box(props: any) { return props.children ?? null }
export default definePart({ component: 'Box', container: true, props: {}, events: [] })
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
        children: [
          {
            id: 'guarded',
            part: 'box',
            boundary: {
              fallback: 'card',
              fallbackTitle: 'Failed',
              fallbackText: 'Try again later',
              resetLabel: 'Retry',
              resetOn: [{ store: 'cart', select: 'total' }, 'cart.total', 'ghost.field', 'plain']
            }
          },
          { id: 'bare', part: 'box', boundary: { resetOn: [] } },
          { id: 'plain', part: 'box' }
        ]
      }
    })
  )
  return root
}

/** Scans the project at `root` and registers the shell plugin. */
async function load(root: string): Promise<IProject> {
  /** Scanned project. */
  const project = await scanProject(root)
  registerPlugin(project.pluginRegistry as IMutablePluginRegistry, shellPlugin)
  return project
}

/** Generated module whose path ends with `suffix`. */
function fileEnding(files: ReadonlyMap<string, string>, suffix: string): string {
  for (const [path, code] of files) if (path.endsWith(suffix)) return code
  throw new Error(`missing ${suffix}`)
}

describe('shell plugin root providers', () => {
  it('adds the error outlet then the dialog host without props by default', async () => {
    /** Project without shell options. */
    const project = await load(seedProject())
    expect(shellPlugin.getAppRootWrappers?.(project, { dev: false })).toEqual([
      {
        modulePath: '@migaia/part-plugin-react/shell',
        component: 'ShellErrorOutletProvider',
        order: 10
      },
      {
        modulePath: '@migaia/part-plugin-react/shell',
        component: 'ShellDialogHostProvider',
        order: 20
      }
    ])
  })

  it('forwards the configured shell options as static props', async () => {
    /** Project with shell options. */
    const project = await load(
      seedProject(`export default {
  pluginOptions: {
    shell: { errorTitle: 'Issues', errorVariant: 'banner', dialogStyle: 'card', dialogTestId: 'dlg' }
  }
}
`)
    )
    /** Wrappers. */
    const wrappers = shellPlugin.getAppRootWrappers?.(project, { dev: true }) ?? []
    expect(wrappers.map((w) => w.propsExpr)).toEqual([
      'errorTitle={"Issues"} errorVariant={"banner"}',
      'dialogStyle={"card"} dialogTestId={"dlg"}'
    ])
    /** Generated app. */
    const app = fileEnding(
      reactTarget.emit(project, buildGraph(project), { outDir: '/out', dev: false }),
      'app.tsx'
    )
    expect(app).toContain(
      '<PluginRoot_0_ShellErrorOutletProvider errorTitle={"Issues"} errorVariant={"banner"}>'
    )
  })
})

describe('boundary layer emitter', () => {
  it('wraps boundary nodes with fallback props and reset keys from bindings, store reads and literals', async () => {
    /** Project. */
    const project = await load(seedProject())
    /** Home page module. */
    const page = fileEnding(
      reactTarget.emit(project, buildGraph(project), { outDir: '/out', dev: false }),
      join('pages', 'home.tsx')
    )
    expect(page).toContain("import { ShellErrorBoundary } from '@migaia/part-plugin-react/shell'")
    expect(page).toContain(
      '<ShellErrorBoundary boundaryId={"guarded"} fallback={"card"} fallbackTitle={"Failed"} fallbackText={"Try again later"} resetLabel={"Retry"} resetKeys={[boundaryReset_0, boundaryReset_1, "ghost.field", "plain"]}>'
    )
    expect(page).toMatch(/const boundaryReset_0 = .*cart/)
    expect(page).toMatch(/const boundaryReset_1 = .*cart/)
    expect(page).toContain('<ShellErrorBoundary boundaryId={"bare"}>')
    expect(page.match(/<ShellErrorBoundary /g)).toHaveLength(2)
  })

  it('emits localized boundary texts through t() and leaves other nodes alone', () => {
    /** Node state stand-in collecting flags and lines. */
    const state = { needT: false, lines: [] as string[] }
    /** Context stand-in collecting imports. */
    const imports: [string, string][] = []
    /** Emit context stand-in; only `imports` and `file` are read for literal boundaries. */
    const ctx = {
      file: '/out/pages/home.tsx',
      imports: { add: (from: string, name: string) => void imports.push([from, name]) }
    }
    /** Node with localized texts. */
    const node = {
      id: 'loc',
      part: 'box',
      boundary: {
        fallbackTitle: { $t: 'errors.title', args: { n: 2 } },
        fallbackText: { $t: 'errors.text' },
        resetLabel: { $t: 'errors.reset' }
      }
    }
    boundaryLayerEmitter.emit?.(ctx as never, state as never, node as never, undefined as never)
    expect(state.needT).toBe(true)
    /** Wrapped element. */
    const out = boundaryLayerEmitter.wrapElement?.(
      ctx as never,
      state as never,
      node as never,
      undefined as never,
      '<X />'
    )
    expect(out).toBe(
      '<ShellErrorBoundary boundaryId={"loc"} fallbackTitle={t("errors.title", {"n":2})} fallbackText={t("errors.text")} resetLabel={t("errors.reset")}><X /></ShellErrorBoundary>'
    )
    expect(imports).toEqual([['@migaia/part-plugin-react/shell', 'ShellErrorBoundary']])
    /** Node without a boundary. */
    const plain = { id: 'p', part: 'box' }
    boundaryLayerEmitter.emit?.(ctx as never, state as never, plain as never, undefined as never)
    expect(
      boundaryLayerEmitter.wrapElement?.(
        ctx as never,
        state as never,
        plain as never,
        undefined as never,
        '<Y />'
      )
    ).toBe('<Y />')
  })
})
