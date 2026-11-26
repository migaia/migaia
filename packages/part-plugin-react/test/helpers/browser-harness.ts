/** Shared temp-project + Vite + Playwright Chromium harness for `@migaia/part-plugin-react` tests. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../../src/index.ts'
import { buildTestViteAliases, REPO_ROOT } from './vite-aliases.ts'

/** Node require rooted at workspace root for Vite and Playwright. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))
/** Node require rooted at `part-plugin-form-rhf` for `react-hook-form`, `zod`, and `valibot`. */
const rhfRequire = createRequire(join(REPO_ROOT, 'packages/part-plugin-form-rhf/package.json'))
/** Node require rooted at `part-plugin-query-tanstack` for `@tanstack/react-query`. */
const tanstackRequire = createRequire(
  join(REPO_ROOT, 'packages/part-plugin-query-tanstack/package.json')
)

/** Live Playwright Chromium + Vite dev server session returned by `launchProjectInBrowser`. */
export type IBrowserSession = {
  readonly page: import('@playwright/test').Page
  readonly errors: readonly string[]
  readonly url: string
  readonly close: () => Promise<void>
}

/** Creates an isolated temp project root registered in `tracker` for `afterEach` cleanup. */
export function makeTempProject(tracker: string[], prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tracker.push(dir)
  return dir
}

/** Writes a UTF-8 file inside `root`, creating parent directories automatically. */
export function writeFile(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/** Builds full Vite alias list including form, router, query, and schema libraries. */
export function buildFullTestAliases(): readonly {
  readonly find: string
  readonly replacement: string
}[] {
  return [
    ...buildTestViteAliases(),
    {
      find: '@migaia/part-plugin-react/context-react',
      replacement: join(REPO_ROOT, 'packages/part-plugin-react/dist/context-react/index.js')
    },
    {
      find: '@migaia/part-plugin-form-rhf/runtime',
      replacement: join(REPO_ROOT, 'packages/part-plugin-form-rhf/dist/runtime-entry.js')
    },
    {
      find: '@migaia/part-plugin-form-rhf',
      replacement: join(REPO_ROOT, 'packages/part-plugin-form-rhf/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-router/runtime',
      replacement: join(REPO_ROOT, 'packages/part-plugin-router/dist/runtime.js')
    },
    {
      find: '@migaia/part-plugin-router',
      replacement: join(REPO_ROOT, 'packages/part-plugin-router/dist/index.js')
    },
    {
      find: '@migaia/part-plugin-query-tanstack/runtime',
      replacement: join(REPO_ROOT, 'packages/part-plugin-query-tanstack/dist/runtime.js')
    },
    {
      find: '@migaia/part-plugin-query-tanstack',
      replacement: join(REPO_ROOT, 'packages/part-plugin-query-tanstack/dist/index.js')
    },
    { find: 'react-hook-form', replacement: rhfRequire.resolve('react-hook-form') },
    { find: 'zod', replacement: rhfRequire.resolve('zod') },
    { find: 'valibot', replacement: rhfRequire.resolve('valibot') },
    {
      find: '@tanstack/react-query',
      replacement: tanstackRequire.resolve('@tanstack/react-query')
    }
  ]
}

/** Cleans up all tracked temporary directories. */
export function cleanupTemps(tracker: string[]): void {
  for (const dir of tracker.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Scans `root`, runs codegen into `<root>/.gen`, writes `index.html` + `entry.tsx`, serves via
 * Vite, and opens the app in headless Chromium.
 */
export async function launchProjectInBrowser(
  root: string,
  entryTsx: string,
  options?: { readonly dev?: boolean }
): Promise<IBrowserSession> {
  const project = await scanProject(root)
  const graph = buildGraph(project)
  const outDir = join(root, '.gen')
  generate(project, graph, { outDir, dev: options?.dev ?? true }, reactTarget)

  writeFile(
    root,
    'index.html',
    '<!doctype html><html><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>\n'
  )
  writeFile(root, 'entry.tsx', entryTsx)

  const vite = rootRequire('vite') as typeof import('vite')
  const pw = rootRequire('@playwright/test') as typeof import('@playwright/test')

  const server = await vite.createServer({
    root,
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
    resolve: { alias: [...buildFullTestAliases()] }
  })
  await server.listen()
  const addr = server.httpServer?.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0
  const url = `http://127.0.0.1:${port}/`

  const browser = await pw.chromium.launch()
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
  })
  await page.goto(url, { waitUntil: 'networkidle' })

  return {
    page,
    errors,
    url,
    async close() {
      await browser.close()
      await server.close()
    }
  }
}
