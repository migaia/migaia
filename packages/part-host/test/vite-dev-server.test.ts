import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import {
  startProjectViteDevServer,
  ViteDevServerPool,
  type IRunningProjectViteDevServer
} from '../src/vite/index.ts'

/** Repository root used to resolve `@migaia/part-plugin-react/dist`. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Active temp directories cleaned up after each test. */
const temps: string[] = []

/** Active Vite dev servers closed after each test. */
const servers: IRunningProjectViteDevServer[] = []

afterEach(async () => {
  for (const srv of servers.splice(0)) {
    await srv.close().catch(() => undefined)
  }
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** Dynamically loads `reactTarget` from built `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built React target module URL. */
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Seeds a minimal metadata project and HTML entry inside a fresh temp directory. */
function createMinimalProject(
  org: string,
  project: string,
  initialTitle: string
): {
  readonly ws: string
  readonly projectsRoot: string
  readonly projRoot: string
  readonly outDir: string
  readonly homePagePath: string
} {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-vite-dev-'))
  temps.push(ws)
  /** Multi-project root scanned by `partCodegen`. */
  const projectsRoot = join(ws, 'projects')
  /** Concrete `<org>/<project>` folder. */
  const projRoot = join(projectsRoot, org, project)
  /** Generated output folder. */
  const outDir = join(ws, '.generated')
  mkdirSync(join(projRoot, 'parts', 'banner'), { recursive: true })
  mkdirSync(join(projRoot, 'pages'), { recursive: true })

  writeFileSync(join(projRoot, 'part.project.json'), JSON.stringify({ org, project }))
  writeFileSync(
    join(projRoot, 'parts', 'banner', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Banner', props: { title: 'string' }, events: [] })`,
      `export function Banner(props: { readonly title?: string }) {`,
      `  return <div data-testid="banner">{props.title}</div>`,
      `}`,
      ''
    ].join('\n')
  )
  /** Path to the `home` page JSON file. */
  const homePagePath = join(projRoot, 'pages', 'home.json')
  writeFileSync(
    homePagePath,
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-banner',
        part: 'banner',
        props: { title: initialTitle }
      }
    })
  )
  writeFileSync(
    join(ws, '_entry.tsx'),
    [
      `import { createRoot } from 'react-dom/client'`,
      `import { App } from './.generated/${org}/${project}/app.tsx'`,
      `const root = document.getElementById('app')`,
      `if (root) createRoot(root).render(<App />)`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(ws, 'index.html'),
    `<!doctype html><html><body><div id="app"></div><script type="module" src="/_entry.tsx"></script></body></html>\n`
  )
  return { ws, projectsRoot, projRoot, outDir, homePagePath }
}

describe('startProjectViteDevServer plugin loading', () => {
  it('refreshes a project whose workspace plugin module imports react through the dev server', async () => {
    /** Built React codegen target. */
    const reactTarget = await loadReactTarget()
    /** Project routed by the React Router plugin, whose entry module imports react. */
    const proj = createMinimalProject('acme', 'routed', 'Routed')
    writeFileSync(
      join(proj.projRoot, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['router-react-router'], router: 'react-router' })\n`
    )
    /** Dev server whose own SSR graph loads the plugin entries. */
    const srv = await startProjectViteDevServer({
      projectsRoot: proj.projectsRoot,
      outDir: proj.outDir,
      viteRoot: proj.ws,
      target: reactTarget,
      defaultProject: 'acme/routed',
      projectDir: proj.projRoot,
      fsAllow: [proj.ws, REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srv)

    await srv.refresh()

    expect(srv.getSlotState()?.lastError).toBeUndefined()
    expect(srv.getSlotState()?.project?.pluginRegistry?.routerEmitters.has('react-router')).toBe(
      true
    )
  }, 30_000)
})

describe('startProjectViteDevServer module invalidation', () => {
  it('serves a regenerated module fresh right after refresh when the output path is a symlink', async () => {
    /** Built React codegen target. */
    const reactTarget = await loadReactTarget()
    // `tmpdir()` is a symlinked path on macOS (/var -> /private/var); Vite keys modules by real path.
    const proj = createMinimalProject('acme', 'fresh', 'Before')
    /** Dev server whose generated output lives under the non-real temp path. */
    const srv = await startProjectViteDevServer({
      projectsRoot: proj.projectsRoot,
      outDir: proj.outDir,
      viteRoot: proj.ws,
      target: reactTarget,
      defaultProject: 'acme/fresh',
      projectDir: proj.projRoot,
      fsAllow: [proj.ws, realpathSync(proj.ws), REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srv)
    /** Fetches the generated page module the way the browser does. */
    const fetchPage = async (): Promise<string> =>
      (await fetch(`${srv.origin}/.generated/acme/fresh/pages/home.tsx`)).text()
    await srv.refresh()
    expect(srv.getSlotState()?.lastError).toBeUndefined()
    expect(await fetchPage()).toContain('Before')

    writeFileSync(
      proj.homePagePath,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'home-banner', part: 'banner', props: { title: 'After' } }
      })
    )
    await srv.refresh()

    expect(srv.getSlotState()?.lastError).toBeUndefined()
    // Requested before Vite's own file watcher reports the rewrite: the refresh itself invalidates.
    expect(await fetchPage()).toContain('After')
  }, 30_000)
})

describe('ViteDevServerPool', () => {
  it('enforces maxSlots with O(1) LRU eviction, idle sweep, and disposeAll', async () => {
    /** Recorded close sequence verifying LRU eviction order. */
    const closed: string[] = []
    /** Pool capped at 2 concurrent slots and 100ms idle timeout. */
    const pool = new ViteDevServerPool<{
      readonly id: string
      readonly close: () => Promise<void>
    }>({
      maxSlots: 2,
      idleMs: 100
    })

    await pool.set('a', { id: 'a', close: async () => void closed.push('a') }, 1000)
    await pool.set('b', { id: 'b', close: async () => void closed.push('b') }, 1010)
    // Touch 'a' so 'b' becomes least-recently-used.
    expect(pool.get('a', 1020)?.id).toBe('a')
    // Adding 'c' must evict 'b', keeping 'a' and 'c'.
    await pool.set('c', { id: 'c', close: async () => void closed.push('c') }, 1030)
    expect(closed).toEqual(['b'])
    expect([...pool.keys()]).toEqual(['a', 'c'])

    // Sweep at t=1125 evicts 'a' (idle 105ms >= 100ms) while keeping 'c' (idle 95ms).
    expect(await pool.sweepIdle(1125)).toBe(1)
    expect(closed).toEqual(['b', 'a'])
    expect(pool.size).toBe(1)

    await pool.disposeAll()
    expect(closed).toEqual(['b', 'a', 'c'])
    expect(pool.size).toBe(0)
  })
})

describe('startProjectViteDevServer', () => {
  it('rejects non-loopback bind hosts with DEV_SERVER_NON_LOOPBACK_HOST', async () => {
    const reactTarget = await loadReactTarget()
    const proj = createMinimalProject('acme', 'loopback-check', 'Hello')
    await expect(
      startProjectViteDevServer({
        projectsRoot: proj.projectsRoot,
        outDir: proj.outDir,
        viteRoot: proj.ws,
        target: reactTarget,
        defaultProject: 'acme/loopback-check',
        projectDir: proj.projRoot,
        host: '0.0.0.0',
        fsAllow: [proj.ws, REPO_ROOT]
      })
    ).rejects.toMatchObject({
      source: 'part.host',
      code: 'DEV_SERVER_NON_LOOPBACK_HOST'
    })
  })

  it('serves under /__preview/ base and keeps sibling Vite server working when another closes', async () => {
    const reactTarget = await loadReactTarget()
    const projA = createMinimalProject('acme', 'slot-a', 'Slot A')
    const projB = createMinimalProject('acme', 'slot-b', 'Slot B Initial')

    /** First concurrent Vite dev server. */
    const srvA = await startProjectViteDevServer({
      projectsRoot: projA.projectsRoot,
      outDir: projA.outDir,
      viteRoot: projA.ws,
      target: reactTarget,
      defaultProject: 'acme/slot-a',
      projectDir: projA.projRoot,
      base: '/__preview/',
      fsAllow: [projA.ws, REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srvA)

    /** Second concurrent Vite dev server. */
    const srvB = await startProjectViteDevServer({
      projectsRoot: projB.projectsRoot,
      outDir: projB.outDir,
      viteRoot: projB.ws,
      target: reactTarget,
      defaultProject: 'acme/slot-b',
      projectDir: projB.projRoot,
      base: '/__preview/',
      fsAllow: [projB.ws, REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srvB)

    /** Transformed HTML served under `/__preview/` includes Vite HMR client. */
    const htmlRes = await fetch(`${srvB.origin}/__preview/`)
    expect(htmlRes.status).toBe(200)
    const html = await htmlRes.text()
    expect(html).toContain('/__preview/@vite/client')

    // Concurrent servers must isolate Vite optimizeDeps caches under their own outDir.
    const cacheA = (srvA.server as unknown as { readonly config?: { readonly cacheDir?: string } })
      .config?.cacheDir
    const cacheB = (srvB.server as unknown as { readonly config?: { readonly cacheDir?: string } })
      .config?.cacheDir
    expect(cacheA).toBe(join(projA.outDir, '.vite-cache'))
    expect(cacheB).toBe(join(projB.outDir, '.vite-cache'))
    expect(cacheA).not.toBe(cacheB)

    // Close slot A; slot B must still refresh cleanly without hitting A's closed SSR runner.
    await srvA.close()
    servers.splice(servers.indexOf(srvA), 1)

    writeFileSync(
      projB.homePagePath,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-banner',
          part: 'banner',
          props: { title: 'Slot B Updated' }
        }
      })
    )
    await srvB.refresh()
    const state = srvB.getSlotState()
    expect(state?.lastError).toBeUndefined()
    expect(state?.project?.pages[0]?.root.props?.title).toBe('Slot B Updated')
  }, 30_000)
})
