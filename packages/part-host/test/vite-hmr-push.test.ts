/**
 * After a refresh rewrites generated modules, the codegen plugin pushes the hot update for each
 * written module itself instead of waiting for the file watcher to notice the write. Under load the
 * watcher event can arrive late or not at all, and the preview then keeps showing the old page.
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { partCodegen } from '../src/vite/index.ts'

/** Repo root, to load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Loads `reactTarget` from the built `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built entry URL. */
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  return ((await import(url)) as { readonly reactTarget: IGenerateTarget }).reactTarget
}

/** Writes a one-page project and returns its roots. */
function createProject(): {
  readonly projectsRoot: string
  readonly page: string
  readonly outDir: string
} {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-hmr-push-'))
  temps.push(ws)
  /** Project root. */
  const root = join(ws, 'projects', 'acme', 'demo')
  mkdirSync(join(root, 'pages'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Box', props: { title: 'string' } })`,
      `export function Box(props: { readonly title?: string }) {`,
      `  return <div>{props.title}</div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'demo' }))
  /** Page metadata file. */
  const page = join(root, 'pages', 'home.json')
  writeFileSync(
    page,
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'box', part: 'box', props: { title: 'Home' } }
    })
  )
  return { projectsRoot: join(ws, 'projects'), page, outDir: join(ws, '.generated') }
}

/** Dev server stand-in recording the modules the plugin asks to hot-reload. */
class FakeDevServer {
  /** Files whose modules were asked to hot-reload, in order. */
  readonly reloaded: string[] = []
  readonly config = { logger: { info: () => undefined, error: () => undefined } }
  readonly moduleGraph = {
    invalidateAll: () => undefined,
    getModulesByFile: (file: string) => [{ file }],
    invalidateModule: () => undefined
  }
  readonly watcher = { add: () => undefined, on: () => undefined }
  readonly middlewares = { use: () => undefined }
  readonly ws = { send: () => undefined }
  /** Runs once while the next refresh scans the project, like an edit landing mid-scan. */
  duringScan: (() => void) | undefined

  /** Loads a project plugin entry; runs `duringScan` first, since the scan loads plugins. */
  async ssrLoadModule(): Promise<Record<string, unknown>> {
    /** Pending mid-scan action. */
    const action = this.duringScan
    this.duringScan = undefined
    action?.()
    return { default: { name: 'hook' } }
  }

  /** Records the reload of `mod`. */
  async reloadModule(mod: unknown): Promise<void> {
    this.reloaded.push((mod as { readonly file: string }).file)
  }

  /** Not used by a refresh. */
  async transformIndexHtml(_url: string, html: string): Promise<string> {
    return html
  }
}

describe('codegen hot update push', () => {
  it('hot-reloads every module a refresh rewrote', async () => {
    /** Project roots. */
    const { projectsRoot, page, outDir } = createProject()
    /** Refresh control the plugin hands out. */
    let refreshSlot: ((projectId?: string) => Promise<void>) | undefined
    /** Codegen plugin under test. */
    const [plugin] = partCodegen({
      projectsRoot,
      outDir,
      target: await loadReactTarget(),
      defaultProject: 'acme/demo',
      onHostReady: (controller) => {
        refreshSlot = controller.refreshSlot
      }
    })
    await plugin!.configResolved!({ command: 'serve' })
    /** Server the plugin is configured with. */
    const server = new FakeDevServer()
    plugin!.configureServer!(server as never)
    writeFileSync(
      page,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'box', part: 'box', props: { title: 'Edited' } }
      })
    )
    await refreshSlot!()
    expect(server.reloaded.some((file) => file.endsWith('home.tsx'))).toBe(true)
  })

  it('hot-reloads a changed project source before the pages generated from it', async () => {
    /** Project roots. */
    const { projectsRoot, page, outDir } = createProject()
    /** Refresh control the plugin hands out. */
    let refreshSlot: ((projectId?: string) => Promise<void>) | undefined
    /** Codegen plugin under test. */
    const [plugin] = partCodegen({
      projectsRoot,
      outDir,
      target: await loadReactTarget(),
      defaultProject: 'acme/demo',
      onHostReady: (controller) => {
        refreshSlot = controller.refreshSlot
      }
    })
    await plugin!.configResolved!({ command: 'serve' })
    /** Server the plugin is configured with. */
    const server = new FakeDevServer()
    plugin!.configureServer!(server as never)
    await refreshSlot!()
    server.reloaded.splice(0)
    // One edit writes a source the page reads and the page itself, as a message edit does.
    /** Part source the generated page imports. */
    const part = join(dirname(dirname(page)), 'parts', 'box', 'index.tsx')
    writeFileSync(part, `${readFileSync(part, 'utf8')}// edited\n`)
    writeFileSync(
      page,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'box', part: 'box', props: { title: 'Edited' } }
      })
    )
    await refreshSlot!()
    /** Position of the part source among the reloads. */
    const partAt = server.reloaded.indexOf(part)
    /** Position of the generated page among the reloads. */
    const pageAt = server.reloaded.findIndex((file) => file.endsWith('home.tsx'))
    expect(partAt).toBeGreaterThanOrEqual(0)
    expect(pageAt).toBeGreaterThan(partAt)
  })

  it('hot-reloads a source an edit changed while the refresh scanned the project', async () => {
    /** Project roots. */
    const { projectsRoot, page, outDir } = createProject()
    /** Project root. */
    const root = dirname(dirname(page))
    // A local plugin makes the scan load a module, which is where the edit lands.
    mkdirSync(join(root, 'plugins', 'hook'), { recursive: true })
    writeFileSync(
      join(root, 'plugins', 'hook', 'plugin.json'),
      JSON.stringify({ name: 'hook', entry: './plugin.mjs' })
    )
    writeFileSync(join(root, 'plugins', 'hook', 'plugin.mjs'), "export default { name: 'hook' }\n")
    writeFileSync(
      join(root, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./plugins/hook'] })\n`
    )
    /** Refresh control the plugin hands out. */
    let refreshSlot: ((projectId?: string) => Promise<void>) | undefined
    /** Codegen plugin under test. */
    const [plugin] = partCodegen({
      projectsRoot,
      outDir,
      target: await loadReactTarget(),
      defaultProject: 'acme/demo',
      onHostReady: (controller) => {
        refreshSlot = controller.refreshSlot
      }
    })
    await plugin!.configResolved!({ command: 'serve' })
    /** Server the plugin is configured with. */
    const server = new FakeDevServer()
    plugin!.configureServer!(server as never)
    await refreshSlot!()
    server.reloaded.splice(0)
    /** Part source the generated page imports. */
    const part = join(root, 'parts', 'box', 'index.tsx')
    // The edit writes the source and then the page, after the refresh began but before it reads pages.
    server.duringScan = () => {
      writeFileSync(part, `${readFileSync(part, 'utf8')}// edited\n`)
      writeFileSync(
        page,
        JSON.stringify({
          id: 'home',
          route: '/',
          root: { id: 'box', part: 'box', props: { title: 'Edited' } }
        })
      )
    }
    await refreshSlot!()
    /** Position of the part source among the reloads. */
    const partAt = server.reloaded.indexOf(part)
    /** Position of the generated page among the reloads. */
    const pageAt = server.reloaded.findIndex((file) => file.endsWith('home.tsx'))
    expect(readFileSync(join(outDir, 'acme', 'demo', 'pages', 'home.tsx'), 'utf8')).toContain(
      'Edited'
    )
    expect(partAt).toBeGreaterThanOrEqual(0)
    expect(pageAt).toBeGreaterThan(partAt)
  })

  it("leaves hot updates of generated scripts to the refresh, not to Vite's file watcher", async () => {
    /** Project roots. */
    const { projectsRoot, page, outDir } = createProject()
    /** Codegen plugin under test. */
    const [plugin] = partCodegen({
      projectsRoot,
      outDir,
      target: await loadReactTarget(),
      defaultProject: 'acme/demo'
    })
    await plugin!.configResolved!({ command: 'serve' })
    /** Watcher hook of the plugin. */
    const hotUpdate = (file: string) =>
      (
        plugin as unknown as {
          readonly hotUpdate: (options: {
            readonly file: string
            readonly modules: readonly unknown[]
          }) => readonly unknown[] | undefined
        }
      ).hotUpdate({ file, modules: [{ file }] })
    // The refresh pushes generated scripts itself, after the sources they read.
    expect(hotUpdate(join(outDir, 'acme', 'demo', 'pages', 'home.tsx'))).toEqual([])
    expect(hotUpdate(join(realpathSync(outDir), 'acme', 'demo', 'wiring.ts'))).toEqual([])
    // Project sources and generated stylesheets keep Vite's own handling.
    expect(hotUpdate(page)).toBeUndefined()
    expect(hotUpdate(join(dirname(dirname(page)), 'parts', 'box', 'index.tsx'))).toBeUndefined()
    expect(hotUpdate(join(outDir, 'acme', 'demo', 'theme.css'))).toBeUndefined()
  })
})
