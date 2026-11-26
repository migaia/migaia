import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildGraph, generate, scanProject } from '../src/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite and sibling built packages without cyclic package deps. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Absolute URL of the built React target entry. */
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Collects all `.js` asset contents under a Vite build output directory. */
function collectJsBundleText(distDir: string): string {
  /** Accumulated JavaScript bundle text across all emitted chunks. */
  const chunks: string[] = []
  /** Stack of directories to traverse. */
  const stack = [distDir]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name.endsWith('.js')) chunks.push(readFileSync(full, 'utf8'))
    }
  }
  return chunks.join('\n')
}

describe('production bundle tree-shaking and dev marker stripping', () => {
  it('omits defineEffect, operations config, data-node markers, and page metadata ids from production bundle', async () => {
    /** Temporary project root for production build test. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-prod-bundle-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'resources'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'parts', 'panel'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    /** Distinct page id whose metadata identifier should not leak into production bundles. */
    const secretPageId = 'internal-order-workspace-page'
    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'bundle-demo' })
    )
    writeFileSync(
      join(root, 'stores', 'orders.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { label: 'Ready' }\n`
    )
    writeFileSync(
      join(root, 'resources', 'orders-api.ts'),
      `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { listOrders: 'fetchOrderList' }, reads: ['listOrders'] })\nexport async function fetchOrderList() { return [] }\n`
    )
    writeFileSync(
      join(root, 'effects', 'refresh.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runRefresh', reads: ['orders'], writes: ['orders'], resources: ['orders-api'] })\nexport async function runRefresh(ctx: any) { await ctx.resources['orders-api'].listOrders(); ctx.stores.orders.setField('label', 'Updated') }\n`
    )
    writeFileSync(
      join(root, 'parts', 'panel', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Panel', props: { text: 'string' }, events: ['press'] })\nexport function Panel(props: { readonly text?: string; readonly onPress?: () => void }) { return <button onClick={props.onPress}>{props.text}</button> }\n`
    )
    writeFileSync(
      join(root, 'pages', `${secretPageId}.json`),
      JSON.stringify({
        id: secretPageId,
        route: '/',
        root: {
          id: 'main-panel',
          part: 'panel',
          bind: { text: { store: 'orders', select: 'label' } },
          on: { press: 'refresh' }
        }
      })
    )

    /** Output directory for production generated source. */
    const outDir = join(root, '.generated')
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Relationship graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    /** Loaded React codegen target. */
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { App } from './.generated/app.tsx'\ncreateRoot(document.getElementById('root')!).render(<App />)\n`
    )

    /** Root Vite module API. */
    const vite = rootRequire('vite') as {
      readonly build: (config: Record<string, unknown>) => Promise<unknown>
    }
    /** Production Vite dist folder. */
    const distDir = join(root, 'dist')
    await vite.build({
      root,
      mode: 'production',
      logLevel: 'silent',
      oxc: { jsx: { runtime: 'automatic', development: false } },
      define: { 'process.env.NODE_ENV': '"production"' },
      resolve: {
        alias: buildTestViteAliases()
      },
      build: {
        outDir: distDir,
        minify: true,
        sourcemap: false,
        emptyOutDir: true
      }
    })

    /** Concatenated production JS bundle text. */
    const bundle = collectJsBundleText(distDir)
    expect(bundle.length).toBeGreaterThan(0)
    expect(bundle).not.toContain('defineEffect')
    expect(bundle).not.toContain('operations')
    expect(bundle).not.toContain('data-node')
    expect(bundle).not.toContain(secretPageId)
  }, 30000)
})
