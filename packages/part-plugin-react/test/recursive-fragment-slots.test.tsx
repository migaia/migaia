import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { buildTestViteAliases } from './helpers/vite-aliases.ts'

/** Repo root used to load root Vite and Playwright Chromium. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Node require rooted at the workspace root package.json. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * Creates a project exercising recursive tree slots, cyclic maxDepth guard, dotted `$result`, and
 * `marker: 'attrs'`.
 */
function createRecursiveTreeProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-rec-slots-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'fragments'), { recursive: true })
  mkdirSync(join(root, 'parts', 'stack'), { recursive: true })
  mkdirSync(join(root, 'parts', 'row-item'), { recursive: true })
  mkdirSync(join(root, 'parts', 'btn'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'tree' }))
  writeFileSync(
    join(root, 'stores', 'tree-state.ts'),
    [
      `import { defineStore } from '@migaia/part-host'`,
      `export default defineStore({ initial: 'initial' })`,
      `export const initial = {`,
      `  categories: [`,
      `    {`,
      `      id: 'c1', name: 'Electronics', hasChildren: true,`,
      `      children: [`,
      `        {`,
      `          id: 'c1-1', name: 'Audio', hasChildren: true,`,
      `          children: [`,
      `            { id: 'c1-1-1', name: 'Headphones', hasChildren: false, children: [] }`,
      `          ]`,
      `        }`,
      `      ]`,
      `    }`,
      `  ],`,
      `  selected: '',`,
      `  nestedResult: '',`,
      `  cyclic: [] as any[]`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'effects', 'make-nested.ts'),
    [
      `import { defineEffect } from '@migaia/part-host'`,
      `export default defineEffect({ run: 'runMakeNested', reads: [], writes: [], resources: [] })`,
      `export function runMakeNested() { return { ok: true, values: { name: 'NestedHeadphones' } } }`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'effects', 'build-cycle.ts'),
    [
      `import { defineEffect } from '@migaia/part-host'`,
      `export default defineEffect({ run: 'runBuildCycle', reads: [], writes: ['tree-state'], resources: [] })`,
      `export function runBuildCycle(ctx: any) {`,
      `  const loop: any = { id: 'cyc', name: 'LoopNode', hasChildren: true, children: [] }`,
      `  loop.children.push(loop)`,
      `  ctx.stores['tree-state'].setField('cyclic', [loop])`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'stack', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Stack', props: { label: 'string' }, events: [], container: true })\nexport function Stack(props: { readonly label?: string; readonly attrs?: Record<string, unknown>; readonly children?: any }) { return <div {...(props.attrs ?? {})}>{props.label ? <span>{props.label}</span> : null}{props.children}</div> }\n`
  )
  writeFileSync(
    join(root, 'parts', 'row-item', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'RowItem', props: { text: 'string' }, events: [], marker: 'attrs' })\nexport function RowItem(props: { readonly text?: string; readonly attrs?: Record<string, unknown> }) { return <tr {...(props.attrs ?? {})}><td>{props.text}</td></tr> }\n`
  )
  writeFileSync(
    join(root, 'parts', 'btn', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Btn', props: { label: 'string' }, events: ['press'] })\nexport function Btn(props: { readonly label?: string; readonly attrs?: Record<string, unknown>; readonly onPress?: () => void }) { return <button {...(props.attrs ?? {})} onClick={props.onPress}>{props.label}</button> }\n`
  )
  writeFileSync(
    join(root, 'fragments', 'cat-tree.json'),
    JSON.stringify({
      id: 'cat-tree',
      recursive: true,
      maxDepth: 5,
      slots: {
        node: { required: true }
      },
      root: {
        id: 't-item',
        part: 'stack',
        children: [
          { id: 't-slot', part: 'stack', slot: 'node' },
          {
            id: 't-children',
            part: 'stack',
            when: { $item: 'hasChildren' },
            template: { rows: { $item: 'children' }, itemKey: 'id' },
            children: [{ id: 't-sub', part: '', fragment: 'cat-tree' }]
          }
        ]
      }
    })
  )
  writeFileSync(
    join(root, 'fragments', 'cyclic-tree.json'),
    JSON.stringify({
      id: 'cyclic-tree',
      recursive: true,
      maxDepth: 4,
      slots: {
        node: { required: true }
      },
      root: {
        id: 'c-item',
        part: 'stack',
        children: [
          { id: 'c-slot', part: 'stack', slot: 'node' },
          {
            id: 'c-children',
            part: 'stack',
            when: { $item: 'hasChildren' },
            template: { rows: { $item: 'children' }, itemKey: 'id' },
            children: [{ id: 'c-sub', part: '', fragment: 'cyclic-tree' }]
          }
        ]
      }
    })
  )
  /** Step JSON declaring a post-step `then` branch reading dotted `$result`. */
  const nestedStep = JSON.parse(
    '{"effect":"make-nested","then":[{"when":{"$result":"ok"},"set":{"store":"tree-state","select":"nestedResult"},"value":{"$result":"values.name"}}]}'
  ) as Record<string, unknown>
  writeFileSync(
    join(root, 'pages', 'categories.json'),
    JSON.stringify({
      id: 'categories',
      route: '/',
      root: {
        id: 'cat-root',
        part: 'stack',
        children: [
          {
            id: 'cat-list',
            part: 'stack',
            data: { testid: 'cat-tree' },
            template: { rows: { store: 'tree-state', select: 'categories' }, itemKey: 'id' },
            children: [
              {
                id: 'cat-tree-use',
                part: '',
                fragment: 'cat-tree',
                slots: {
                  node: {
                    id: 'cat-row',
                    part: 'stack',
                    data: { cat: { $item: 'id' } },
                    children: [
                      {
                        id: 'cat-action',
                        part: 'btn',
                        props: { label: { $item: 'name' } },
                        data: { action: { $item: 'id' } },
                        on: {
                          press: {
                            steps: [
                              {
                                set: { store: 'tree-state', select: 'selected' },
                                value: { $item: 'id' }
                              }
                            ]
                          }
                        }
                      }
                    ]
                  }
                }
              }
            ]
          },
          {
            id: 'selected-view',
            part: 'stack',
            bind: { label: { store: 'tree-state', select: 'selected' } },
            data: { testid: 'selected-cat' }
          },
          {
            id: 'nested-btn',
            part: 'btn',
            props: { label: 'RunNested' },
            data: { testid: 'nested-btn' },
            on: {
              press: {
                steps: [nestedStep]
              }
            }
          },
          {
            id: 'nested-view',
            part: 'stack',
            bind: { label: { store: 'tree-state', select: 'nestedResult' } },
            data: { testid: 'nested-result' }
          },
          {
            id: 'cycle-btn',
            part: 'btn',
            props: { label: 'LoadCycle' },
            data: { testid: 'cycle-btn' },
            on: { press: 'build-cycle' }
          },
          {
            id: 'cyclic-list',
            part: 'stack',
            data: { testid: 'cyclic-tree' },
            template: { rows: { store: 'tree-state', select: 'cyclic' }, itemKey: 'id' },
            children: [
              {
                id: 'cyclic-use',
                part: '',
                fragment: 'cyclic-tree',
                slots: {
                  node: {
                    id: 'cyclic-row',
                    part: 'stack',
                    props: { label: { $item: 'name' } },
                    data: { 'cyclic-node': 'yes' }
                  }
                }
              }
            ]
          },
          {
            id: 'attr-marker-row',
            part: 'row-item',
            props: { text: 'DirectMarker' }
          }
        ]
      }
    })
  )
  return root
}

describe('recursive fragment host slots, cyclic maxDepth stop, dotted $result, and attrs marker', () => {
  it('renders host slot actions at all 3 levels, halts cyclic trees at maxDepth, resolves dotted $result, and emits marker:attrs without wrapper div', async () => {
    const root = createRecursiveTreeProject()
    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    generate(project, graph, { outDir, dev: true }, reactTarget)

    // Verify `marker: 'attrs'` places data-node/data-part directly into attrs without a wrapper div.
    const generatedPage = readFileSync(join(outDir, 'pages', 'categories.tsx'), 'utf8')
    expect(generatedPage).toContain('"data-node": "attr-marker-row"')
    expect(generatedPage).toContain('"data-part": "row-item"')
    expect(generatedPage).not.toContain('<div data-node="attr-marker-row"')

    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { Page_categories } from './.generated/pages/categories.tsx'\ncreateRoot(document.getElementById('root')!).render(<Page_categories />)\n`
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
            evaluate: <T>(fn: () => T) => Promise<T>
            waitForFunction: (fn: () => boolean) => Promise<void>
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
      await page.waitForFunction(() => Boolean(document.querySelector('[data-action="c1-1-1"]')))

      // 1. All 3 levels render with the host slot action button present at every level.
      const actions = await page.evaluate(() => {
        const result: string[] = []
        for (const b of document.querySelectorAll('[data-testid="cat-tree"] button[data-action]')) {
          result.push(`${b.getAttribute('data-action')}:${b.textContent}`)
        }
        return result
      })
      expect(actions).toEqual(['c1:Electronics', 'c1-1:Audio', 'c1-1-1:Headphones'])

      // Clicking the depth-3 host slot button dispatches its `$item.id`.
      await page.click('[data-action="c1-1-1"]')
      await page.waitForFunction(
        () => document.querySelector('[data-testid="selected-cat"]')?.textContent === 'c1-1-1'
      )

      // 2. Dotted `$result: 'values.name'` extracts nested field inside `then`.
      await page.click('[data-testid="nested-btn"]')
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="nested-result"]')?.textContent ===
          'NestedHeadphones'
      )

      // 3. Cyclic data halts cleanly at `maxDepth: 4` (depths 1, 2, 3 rendered; depth 4 stops).
      await page.click('[data-testid="cycle-btn"]')
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid="cyclic-tree"] [data-cyclic-node]').length > 0
      )
      const cyclicCount = await page.evaluate(
        () => document.querySelectorAll('[data-testid="cyclic-tree"] [data-cyclic-node]').length
      )
      expect(cyclicCount).toBeGreaterThan(0)
      expect(cyclicCount).toBeLessThan(4)
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)
})
