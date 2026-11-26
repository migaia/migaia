import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { setPluginModuleLoader } from '../src/index.ts'
import { partCodegen, type IViteDevServerLike } from '../src/vite/index.ts'

/** Repo root used to load root Vite and the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  setPluginModuleLoader(
    (entryPath) => import(pathToFileURL(entryPath).href) as Promise<Record<string, unknown>>
  )
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Builds a minimal form-engine plugin source string tagging generated pages with `marker`. */
function formPluginSource(marker: string): string {
  return [
    `export default {`,
    `  name: 'hot-form',`,
    `  formEmitters: {`,
    `    'hot-form': {`,
    `      name: 'hot-form',`,
    `      emitForm(ctx) {`,
    `        ctx.lines.push('  const ' + ctx.formVar + ' = { engineMarker: ${JSON.stringify(marker)} }')`,
    `        ctx.props.push('engineMarker={' + ctx.formVar + '.engineMarker}')`,
    `      }`,
    `    }`,
    `  }`,
    `}`,
    ''
  ].join('\n')
}

describe('dev/build output isolation and live plugin hot-reload', () => {
  it('keeps dev data-node markers intact after a production build and hot-reloads edited form-engine plugin code', async () => {
    /** Temporary workspace holding projects/, plugins/, and .generated/. */
    const ws = mkdtempSync(join(tmpdir(), 'tianshu-dev-build-'))
    temps.push(ws)
    const projectsRoot = join(ws, 'projects')
    const pluginsRoot = join(ws, 'plugins')
    const projRoot = join(projectsRoot, 'acme', 'demo')
    const pluginDir = join(pluginsRoot, 'hot-form')
    const outDir = join(ws, '.generated')

    mkdirSync(pluginDir, { recursive: true })
    mkdirSync(join(projRoot, 'models'), { recursive: true })
    mkdirSync(join(projRoot, 'parts', 'form-card'), { recursive: true })
    mkdirSync(join(projRoot, 'pages'), { recursive: true })

    writeFileSync(
      join(pluginDir, 'plugin.json'),
      JSON.stringify({ name: 'hot-form', entry: './plugin.ts' })
    )
    /** Path to the form-engine plugin entry edited mid-session. */
    const pluginEntry = join(pluginDir, 'plugin.ts')
    writeFileSync(pluginEntry, formPluginSource('ENGINE_V1'))

    writeFileSync(
      join(projRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'demo' })
    )
    writeFileSync(
      join(projRoot, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['hot-form'] })\n`
    )
    writeFileSync(
      join(projRoot, 'models', 'item.ts'),
      `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { name: { type: 'string' } } })\n`
    )
    writeFileSync(
      join(projRoot, 'parts', 'form-card', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'FormCard', props: { engineMarker: 'string' }, events: [] })\nexport function FormCard() { return null }\n`
    )
    writeFileSync(
      join(projRoot, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'card-1', part: 'form-card', form: { model: 'item', engine: 'hot-form' } }
      })
    )

    const reactTarget = await loadReactTarget()
    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        ssrLoadModule: (id: string) => Promise<Record<string, unknown>>
        moduleGraph: { invalidateAll: () => void }
        close: () => Promise<void>
      }>
    }
    const viteServer = await vite.createServer({
      root: ws,
      logLevel: 'silent',
      server: { middlewareMode: true }
    })

    try {
      /** Watcher change listeners registered by `partCodegen`. */
      const changeListeners: ((file: string) => void)[] = []
      /** Dev server adapter backed by real Vite `ssrLoadModule` and `moduleGraph.invalidateAll`. */
      const serverAdapter: IViteDevServerLike = {
        config: { logger: { info: () => {}, error: () => {} } },
        moduleGraph: { invalidateAll: () => viteServer.moduleGraph.invalidateAll() },
        watcher: {
          add: () => {},
          on: (event, fn) => {
            if (event === 'change') changeListeners.push(fn)
          }
        },
        middlewares: { use: () => {} },
        ssrLoadModule: (entry) => viteServer.ssrLoadModule(entry),
        transformIndexHtml: async (_u, html) => html
      }

      // 1. Start dev plugin -> writes dev output with data-node markers and ENGINE_V1.
      const [devPlugin] = partCodegen({ projectsRoot, pluginsRoot, outDir, target: reactTarget })
      devPlugin.configureServer?.(serverAdapter)
      devPlugin.config?.({}, { command: 'serve' })
      await devPlugin.configResolved?.({ command: 'serve' })

      const devPagePath = join(outDir, 'acme', 'demo', 'pages', 'home.tsx')
      const devInitial = readFileSync(devPagePath, 'utf8')
      expect(devInitial).toContain('data-node="card-1"')
      expect(devInitial).toContain('data-part="form-card"')
      expect(devInitial).toContain('ENGINE_V1')

      // 2. Execute production build plugin -> writes to `<outDir>-build` without data-node; dev page keeps markers.
      const [buildPlugin] = partCodegen({ projectsRoot, pluginsRoot, outDir, target: reactTarget })
      buildPlugin.config?.({}, { command: 'build' })
      await buildPlugin.configResolved?.({ command: 'build' })

      const prodCode = buildPlugin.load?.(devPagePath) ?? ''
      expect(prodCode).not.toContain('data-node=')
      expect(readFileSync(devPagePath, 'utf8')).toContain('data-node="card-1"')

      // 3. Edit form-engine plugin code -> dev page regenerates with ENGINE_V2 without restart.
      writeFileSync(pluginEntry, formPluginSource('ENGINE_V2'))
      for (const fn of changeListeners) fn(pluginEntry)
      await new Promise((r) => setTimeout(r, 150))
      expect(readFileSync(devPagePath, 'utf8')).toContain('ENGINE_V2')
      expect(readFileSync(devPagePath, 'utf8')).not.toContain('ENGINE_V1')

      // 4. Revert form-engine plugin code -> dev page automatically restores ENGINE_V1.
      writeFileSync(pluginEntry, formPluginSource('ENGINE_V1'))
      for (const fn of changeListeners) fn(pluginEntry)
      await new Promise((r) => setTimeout(r, 150))
      expect(readFileSync(devPagePath, 'utf8')).toContain('ENGINE_V1')
    } finally {
      await viteServer.close()
    }
  }, 30000)
})
