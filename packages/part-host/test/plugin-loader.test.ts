import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { HostErrorCode } from '../src/index.ts'
import {
  partCodegen,
  type IPartCodegenController,
  type IViteDevServerLike
} from '../src/vite/index.ts'

/** Repo root used to load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary workspaces removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Module loader a fake dev server answers `ssrLoadModule` with. */
type IFakeLoader = (entryPath: string) => Promise<Record<string, unknown>>

/** One booted dev host: its controller and the entry paths its own server was asked to load. */
type IBootedHost = {
  readonly controller: IPartCodegenController
  readonly loaded: string[]
}

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Native ESM import, used by fake servers that load modules successfully. */
function importNative(entryPath: string): Promise<Record<string, unknown>> {
  return import(pathToFileURL(entryPath).href) as Promise<Record<string, unknown>>
}

/**
 * Writes `<ws>/projects/acme/<name>` whose only plugin has a valid native `plugin.mjs` entry, and
 * returns the projects root.
 */
function writeWorkspaceWithEntryPlugin(name: string): string {
  /** Temporary workspace. */
  const ws = mkdtempSync(join(tmpdir(), 'part-plugin-loader-'))
  temps.push(ws)
  /** Project root inside the workspace. */
  const root = join(ws, 'projects', 'acme', name)
  mkdirSync(join(root, 'plugins', 'alpha'), { recursive: true })
  writeFileSync(
    join(root, 'plugins', 'alpha', 'plugin.json'),
    JSON.stringify({ name: 'alpha', entry: './plugin.mjs' })
  )
  writeFileSync(
    join(root, 'plugins', 'alpha', 'plugin.mjs'),
    `export default { name: 'alpha', layerEmitters: [{ name: 'alpha-layer' }] }\n`
  )
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: name }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./plugins/alpha'] })\n`
  )
  return join(ws, 'projects')
}

/** Boots `partCodegen` for one project against a fake dev server answering with `load`. */
async function bootHost(name: string, load: IFakeLoader): Promise<IBootedHost> {
  /** Entry paths this host's server was asked to load. */
  const loaded: string[] = []
  /** Controller handed out through `onHostReady`. */
  let controller: IPartCodegenController | undefined
  /** Projects root of this host. */
  const projectsRoot = writeWorkspaceWithEntryPlugin(name)
  const [plugin] = partCodegen({
    projectsRoot,
    outDir: join(projectsRoot, '..', '.generated'),
    target: await loadReactTarget(),
    defaultProject: `acme/${name}`,
    onHostReady: (ready) => {
      controller = ready
    }
  })
  /** Minimal Vite dev server double recording every module load. */
  const server: IViteDevServerLike = {
    config: { logger: { info: () => {}, error: () => {} } },
    moduleGraph: { invalidateAll: () => {} },
    watcher: { add: () => {}, on: () => {} },
    middlewares: { use: () => {} },
    ws: { send: () => {} },
    ssrLoadModule: (entry) => {
      loaded.push(entry)
      return load(entry)
    },
    transformIndexHtml: async (_u, html) => html
  }
  plugin.config?.({}, { command: 'serve' })
  await plugin.configResolved?.({ command: 'serve' })
  plugin.configureServer?.(server)
  expect(controller).toBeDefined()
  return { controller: controller!, loaded }
}

describe('plugin entry loading in dev hosts', () => {
  it('loads each project plugin through the dev server of the host that owns the project', async () => {
    /** First host; its server loads modules normally. */
    const first = await bootHost('first', importNative)
    /** Second, newer host; its server cannot load the first project's files. */
    const second = await bootHost('second', (entry) =>
      entry.includes('/first/')
        ? Promise.reject(new Error('outside this server fs.allow'))
        : importNative(entry)
    )
    first.loaded.length = 0
    second.loaded.length = 0

    await first.controller.refreshSlot()

    expect(first.controller.getSlotState()?.lastError).toBeUndefined()
    expect(first.loaded.some((entry) => entry.endsWith('plugin.mjs'))).toBe(true)
    expect(second.loaded).toEqual([])
  })

  it('surfaces a plugin module error from the dev server instead of importing natively', async () => {
    /** Error a plugin module with a syntax error raises inside the dev server. */
    const moduleError = new SyntaxError('Unexpected token in plugin module')
    /** Host whose server fails to evaluate the (natively valid) plugin entry. */
    const host = await bootHost('broken', () => Promise.reject(moduleError))

    await host.controller.refreshSlot()

    /** Last refresh error recorded for the project. */
    const lastError = host.controller.getSlotState()?.lastError ?? ''
    expect(lastError).toContain(HostErrorCode.PLUGIN_ENTRY_INVALID)
    expect(lastError).toContain('Unexpected token in plugin module')
    expect(host.loaded.some((entry) => entry.endsWith('plugin.mjs'))).toBe(true)
  })

  it('lists every entry of an aggregate plugin module error in the refresh error', async () => {
    /** Aggregate failure whose entries name the real problems. */
    const moduleError = new AggregateError(
      [new SyntaxError('first module broken'), new Error('second module broken')],
      'plugin modules failed'
    )
    /** Host whose server rejects the plugin entry with the aggregate. */
    const host = await bootHost('aggregate', () => Promise.reject(moduleError))

    await host.controller.refreshSlot()

    /** Last refresh error recorded for the project. */
    const lastError = host.controller.getSlotState()?.lastError ?? ''
    expect(lastError).toContain(HostErrorCode.PLUGIN_ENTRY_INVALID)
    expect(lastError).toContain('plugin modules failed')
    expect(lastError).toContain('first module broken')
    expect(lastError).toContain('second module broken')
  })
})
