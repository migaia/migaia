import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { HostErrorCode, buildGraph, checkProject, generate, scanProject } from '../src/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite, Playwright Chromium, and built React target. */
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
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

describe('event-chain extensions: parallel all abort, dynamic enabled observer, and recursive fragments', () => {
  it('aborts sibling branch via AbortSignal and enters catch when one branch of `all` fails', async () => {
    /** Temporary project exercising parallel `all` branches with cancellation and `catch`. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-all-abort-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'parts', 'trigger'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'all' }))
    writeFileSync(
      join(root, 'stores', 'status.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { siblingAborted: false, caught: '' }\n`
    )
    writeFileSync(
      join(root, 'effects', 'fail-fast.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runFail', reads: [], writes: [], resources: [] })\nexport async function runFail() { await new Promise((r) => setTimeout(r, 10)); throw new Error('branch-boom') }\n`
    )
    writeFileSync(
      join(root, 'effects', 'slow-sibling.ts'),
      [
        `import { defineEffect } from '@migaia/part-host'`,
        `export default defineEffect({ run: 'runSlow', reads: [], writes: ['status'], resources: [] })`,
        `export function runSlow(ctx: any) {`,
        `  return new Promise<void>((resolvePromise) => {`,
        `    const onAbort = () => { ctx.stores.status.setField('siblingAborted', true); resolvePromise() }`,
        `    if (ctx.signal?.aborted) { onAbort(); return }`,
        `    ctx.signal?.addEventListener('abort', onAbort, { once: true })`,
        `  })`,
        `}`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'parts', 'trigger', 'index.tsx'),
      [
        `import { definePart } from '@migaia/part-host'`,
        `export default definePart({ component: 'Trigger', props: { aborted: 'boolean', caught: 'string' }, events: ['press'] })`,
        `export function Trigger(props: { readonly aborted?: boolean; readonly caught?: string; readonly onPress?: () => void }) {`,
        `  return <div><button data-testid="run" onClick={props.onPress}>Run</button><span data-testid="aborted">{String(props.aborted)}</span><span data-testid="caught">{props.caught}</span></div>`,
        `}`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 't1',
          part: 'trigger',
          bind: {
            aborted: { store: 'status', select: 'siblingAborted' },
            caught: { store: 'status', select: 'caught' }
          },
          on: {
            press: {
              steps: [
                {
                  all: [{ effect: 'fail-fast' }, { effect: 'slow-sibling' }],
                  catch: [
                    {
                      steps: [
                        { set: { store: 'status', select: 'caught' }, value: { $error: 'message' } }
                      ]
                    }
                  ]
                }
              ]
            }
          }
        }
      })
    )

    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { Page_home } from './.generated/pages/home.tsx'\ncreateRoot(document.getElementById('root')!).render(<Page_home />)\n`
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            click: (sel: string) => Promise<void>
            textContent: (sel: string) => Promise<string | null>
            waitForFunction: (
              expr: string,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      resolve: {
        alias: buildTestViteAliases()
      }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const page = await browser.newPage()
      await page.goto(server.resolvedUrls!.local[0])
      await page.click('[data-testid="run"]')
      await page.waitForFunction(
        `document.querySelector('[data-testid="caught"]')?.textContent === 'branch-boom' && document.querySelector('[data-testid="aborted"]')?.textContent === 'true'`,
        undefined,
        { timeout: 10000 }
      )
      expect(await page.textContent('[data-testid="aborted"]')).toBe('true')
      expect(await page.textContent('[data-testid="caught"]')).toBe('branch-boom')
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)

  it('stops and resumes an observer event chain dynamically when its `enabled` binding toggles', async () => {
    /** Temporary project toggling `enabled` on a `window-resize` observer chain. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-enabled-obs-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'parts', 'panel'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'obs' }))
    writeFileSync(
      join(root, 'stores', 'obs.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { active: true, hits: 0 }\n`
    )
    writeFileSync(
      join(root, 'effects', 'bump.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runBump', reads: ['obs'], writes: ['obs'], resources: [] })\nexport function runBump(ctx: any) { ctx.stores.obs.setField('hits', ctx.stores.obs.get().hits + 1) }\n`
    )
    writeFileSync(
      join(root, 'effects', 'toggle.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runToggle', reads: ['obs'], writes: ['obs'], resources: [] })\nexport function runToggle(ctx: any) { ctx.stores.obs.setField('active', !ctx.stores.obs.get().active) }\n`
    )
    writeFileSync(
      join(root, 'parts', 'panel', 'index.tsx'),
      [
        `import { definePart } from '@migaia/part-host'`,
        `export default definePart({ component: 'Panel', props: { hits: 'number', active: 'boolean' }, events: ['toggle'] })`,
        `export function Panel(props: { readonly hits?: number; readonly active?: boolean; readonly onToggle?: () => void }) {`,
        `  return <div><span data-testid="hits">{props.hits}</span><span data-testid="active">{String(props.active)}</span><button data-testid="toggle" onClick={props.onToggle}>Toggle</button></div>`,
        `}`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'p1',
          part: 'panel',
          bind: {
            hits: { store: 'obs', select: 'hits' },
            active: { store: 'obs', select: 'active' }
          },
          on: {
            toggle: 'toggle',
            'window-resize': {
              source: 'window-resize',
              enabled: { store: 'obs', select: 'active' },
              steps: [{ effect: 'bump' }]
            }
          }
        }
      })
    )

    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)
    expect(readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')).toContain('useObserverEvent')

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { Page_home } from './.generated/pages/home.tsx'\ncreateRoot(document.getElementById('root')!).render(<Page_home />)\n`
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            click: (sel: string) => Promise<void>
            textContent: (sel: string) => Promise<string | null>
            evaluate: <T>(expr: string) => Promise<T>
            waitForFunction: (
              expr: string,
              arg?: unknown,
              opts?: { readonly timeout?: number }
            ) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      resolve: {
        alias: buildTestViteAliases()
      }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const page = await browser.newPage()
      await page.goto(server.resolvedUrls!.local[0])
      await page.waitForFunction(
        `document.querySelector('[data-testid="active"]')?.textContent === 'true'`
      )

      // Enabled = true: resize triggers observer.
      await page.evaluate(`window.dispatchEvent(new Event('resize'))`)
      await page.waitForFunction(
        `Number(document.querySelector('[data-testid="hits"]')?.textContent) >= 1`
      )
      const afterFirst = Number(await page.textContent('[data-testid="hits"]'))

      // Toggle enabled -> false: resize must NOT increment hits.
      await page.click('[data-testid="toggle"]')
      await page.waitForFunction(
        `document.querySelector('[data-testid="active"]')?.textContent === 'false'`
      )
      await page.evaluate(`window.dispatchEvent(new Event('resize'))`)
      await new Promise((r) => setTimeout(r, 80))
      expect(Number(await page.textContent('[data-testid="hits"]'))).toBe(afterFirst)

      // Toggle enabled -> true again: resize resumes incrementing hits.
      await page.click('[data-testid="toggle"]')
      await page.waitForFunction(
        `document.querySelector('[data-testid="active"]')?.textContent === 'true'`
      )
      await page.evaluate(`window.dispatchEvent(new Event('resize'))`)
      await page.waitForFunction(
        `Number(document.querySelector('[data-testid="hits"]')?.textContent) > 1`
      )
      expect(Number(await page.textContent('[data-testid="hits"]'))).toBeGreaterThan(afterFirst)
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)

  it('rejects unguarded self-referencing recursive fragments in checkProject while allowing template/when guarded ones', async () => {
    /** Temporary project comparing an unguarded self-recursive fragment against a data-guarded tree. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-rec-check-'))
    temps.push(root)
    mkdirSync(join(root, 'fragments'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'rec' }))
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
    )
    // Unguarded infinite recursion: no `template` and no `when`.
    writeFileSync(
      join(root, 'fragments', 'bad-loop.json'),
      JSON.stringify({
        id: 'bad-loop',
        recursive: true,
        root: {
          id: 'loop-root',
          part: 'box',
          children: [{ id: 'loop-self', part: '', fragment: 'bad-loop' }]
        }
      })
    )
    // Data-guarded recursion via `when` + `template`.
    writeFileSync(
      join(root, 'fragments', 'good-tree.json'),
      JSON.stringify({
        id: 'good-tree',
        recursive: true,
        maxDepth: 8,
        root: {
          id: 'tree-root',
          part: 'box',
          children: [
            {
              id: 'tree-kids',
              part: 'box',
              when: { $item: 'hasChildren' },
              template: { rows: { $item: 'children' }, itemKey: 'id' },
              children: [{ id: 'tree-self', part: '', fragment: 'good-tree' }]
            }
          ]
        }
      })
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', route: '/', root: { id: 'p', part: 'box' } })
    )

    const project = await scanProject(root)
    const errors = checkProject(project).filter((f) => f.level === 'error')
    expect(
      errors.some(
        (e) =>
          e.path === 'fragments/bad-loop.json' &&
          e.message.includes(HostErrorCode.INFINITE_FRAGMENT_RECURSION)
      )
    ).toBe(true)
    expect(errors.some((e) => e.path === 'fragments/good-tree.json')).toBe(false)
  })

  it('renders a 5-level recursive fragment tree and re-renders only the mutated branch when a leaf updates', async () => {
    /** Temporary project rendering a 5-level tree with two top-level branches. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-tree5-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'fragments'), { recursive: true })
    mkdirSync(join(root, 'parts', 'stack'), { recursive: true })
    mkdirSync(join(root, 'parts', 'leaf-box'), { recursive: true })
    mkdirSync(join(root, 'parts', 'btn'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 't5' }))
    writeFileSync(
      join(root, 'stores', 'tree.ts'),
      [
        `import { defineStore } from '@migaia/part-host'`,
        `export default defineStore({ initial: 'initial' })`,
        `const branchA = { id: 'left1', label: 'Left1', hasChildren: true, children: [{ id: 'left2', label: 'Left2', hasChildren: true, children: [{ id: 'left3', label: 'Left3', hasChildren: true, children: [{ id: 'left4', label: 'Left4', hasChildren: true, children: [{ id: 'left5', label: 'Left5', hasChildren: false, children: [] }] }] }] }] }`,
        `const branchB = { id: 'right1', label: 'Right1', hasChildren: true, children: [{ id: 'right2', label: 'Right2', hasChildren: true, children: [{ id: 'right3', label: 'Right3', hasChildren: true, children: [{ id: 'right4', label: 'Right4', hasChildren: true, children: [{ id: 'right5', label: 'Right5', hasChildren: false, children: [] }] }] }] }] }`,
        `export const initial = { roots: [branchA, branchB] }`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'effects', 'update-leaf.ts'),
      [
        `import { defineEffect } from '@migaia/part-host'`,
        `export default defineEffect({ run: 'runUpdateLeaf', reads: ['tree'], writes: ['tree'], resources: [] })`,
        `function patchLeaf(node: any): any {`,
        `  if (node.id === 'left5') return { ...node, label: 'Left5-Updated' }`,
        `  return { ...node, children: node.children.map(patchLeaf) }`,
        `}`,
        `export function runUpdateLeaf(ctx: any) {`,
        `  const [a, b] = ctx.stores.tree.get().roots`,
        `  ctx.stores.tree.setField('roots', [patchLeaf(a), b])`,
        `}`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'parts', 'stack', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Stack', props: {}, events: [], container: true })\nexport function Stack(props: { readonly children?: any }) { return <div>{props.children}</div> }\n`
    )
    writeFileSync(
      join(root, 'parts', 'leaf-box', 'index.tsx'),
      [
        `import { definePart } from '@migaia/part-host'`,
        `export default definePart({ component: 'LeafBox', props: { nodeId: 'string', label: 'string' }, events: [] })`,
        `export function LeafBox(props: { readonly nodeId?: string; readonly label?: string }) {`,
        `  const counts = ((window as any).__treeRenders ??= {})`,
        `  if (props.nodeId) counts[props.nodeId] = (counts[props.nodeId] ?? 0) + 1`,
        `  return <span data-node-id={props.nodeId}>{props.label}</span>`,
        `}`,
        ''
      ].join('\n')
    )
    writeFileSync(
      join(root, 'parts', 'btn', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Btn', props: { label: 'string' }, events: ['press'] })\nexport function Btn(props: { readonly label?: string; readonly onPress?: () => void }) { return <button data-testid="mutate-leaf" onClick={props.onPress}>{props.label}</button> }\n`
    )
    writeFileSync(
      join(root, 'fragments', 'deep-tree.json'),
      JSON.stringify({
        id: 'deep-tree',
        recursive: true,
        maxDepth: 10,
        slots: { node: { required: true } },
        root: {
          id: 'dt-item',
          part: 'stack',
          children: [
            { id: 'dt-slot', part: 'stack', slot: 'node' },
            {
              id: 'dt-children',
              part: 'stack',
              when: { $item: 'hasChildren' },
              template: { rows: { $item: 'children' }, itemKey: 'id' },
              children: [{ id: 'dt-self', part: '', fragment: 'deep-tree' }]
            }
          ]
        }
      })
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'page-root',
          part: 'stack',
          children: [
            {
              id: 'btn-update',
              part: 'btn',
              props: { label: 'Update Leaf' },
              on: { press: 'update-leaf' }
            },
            {
              id: 'tree-list',
              part: 'stack',
              template: { rows: { store: 'tree', select: 'roots' }, itemKey: 'id' },
              children: [
                {
                  id: 'tree-branch',
                  part: '',
                  fragment: 'deep-tree',
                  slots: {
                    node: {
                      id: 'tree-label',
                      part: 'leaf-box',
                      props: { nodeId: { $item: 'id' }, label: { $item: 'label' } }
                    }
                  }
                }
              ]
            }
          ]
        }
      })
    )

    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { Page_home } from './.generated/pages/home.tsx'\ncreateRoot(document.getElementById('root')!).render(<Page_home />)\n`
    )

    const vite = rootRequire('vite') as {
      readonly createServer: (config: Record<string, unknown>) => Promise<{
        listen: (port?: number) => Promise<void>
        close: () => Promise<void>
        resolvedUrls: { readonly local: readonly string[] } | null
      }>
    }
    const playwright = rootRequire('@playwright/test') as {
      readonly chromium: {
        launch: (opts: { readonly headless: boolean }) => Promise<{
          newPage: () => Promise<{
            goto: (url: string) => Promise<void>
            click: (sel: string) => Promise<void>
            evaluate: <T>(expr: string) => Promise<T>
            waitForFunction: (expr: string) => Promise<void>
          }>
          close: () => Promise<void>
        }>
      }
    }

    const server = await vite.createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, strictPort: false, fs: { allow: [REPO_ROOT, root] } },
      resolve: {
        alias: buildTestViteAliases()
      }
    })
    const browser = await playwright.chromium.launch({ headless: true })
    try {
      await server.listen()
      const page = await browser.newPage()
      await page.goto(server.resolvedUrls!.local[0])
      await page.waitForFunction(
        `document.querySelector('[data-node-id="left5"]')?.textContent === 'Left5' && document.querySelector('[data-node-id="right5"]')?.textContent === 'Right5'`
      )

      // Reset render counts, then mutate leaf left5 -> only left branch re-renders, right branch stays at 0.
      await page.evaluate(
        `(() => { for (const k of Object.keys(window.__treeRenders)) window.__treeRenders[k] = 0 })()`
      )
      await page.click('[data-testid="mutate-leaf"]')
      await page.waitForFunction(
        `document.querySelector('[data-node-id="left5"]')?.textContent === 'Left5-Updated'`
      )
      const after = await page.evaluate<Record<string, number>>(`window.__treeRenders`)
      expect(after.left5).toBeGreaterThan(0)
      expect(after.right1).toBe(0)
      expect(after.right5).toBe(0)
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)
})
