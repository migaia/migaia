import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  generate,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry
} from '@migaia/part-host'
import { createReactTarget, reactTarget } from '../src/index.ts'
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

/** Creates a project with dedicated pages exercising every node layer cleanly. */
function createLayerMatrixProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-layers-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'hooks'), { recursive: true })
  mkdirSync(join(root, 'models'), { recursive: true })
  mkdirSync(join(root, 'fragments'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'parts', 'crash'), { recursive: true })
  mkdirSync(join(root, 'parts', 'input'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'layers' }))
  writeFileSync(
    join(root, 'stores', 'app-state.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { title: 'BoundTitle', visible: true, items: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], clicks: 0, theme: 'warm' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'local-state.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial', scope: 'part' })\nexport const initial = { localCount: 7 }\n`
  )
  writeFileSync(
    join(root, 'contexts', 'theme-ctx.ts'),
    `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { theme: { store: 'app-state', select: 'theme' } } })\n`
  )
  writeFileSync(
    join(root, 'hooks', 'greeting.ts'),
    `import { defineHook } from '@migaia/part-host'\nexport default defineHook({ use: 'useGreeting', args: { who: 'string' }, result: { text: 'string' } })\nexport function useGreeting(args?: { readonly who?: string }) { return { text: 'Hello ' + (args?.who ?? 'World') } }\n`
  )
  writeFileSync(
    join(root, 'models', 'profile.ts'),
    `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { name: { type: 'string', required: true, default: 'Ada' } } })\n`
  )
  writeFileSync(
    join(root, 'fragments', 'slot-box.json'),
    JSON.stringify({
      id: 'slot-box',
      slots: { content: { required: true } },
      root: {
        id: 'sb-root',
        part: 'box',
        props: { label: 'FragmentShell' },
        children: [{ id: 'sb-slot', part: 'box', slot: 'content' }]
      }
    })
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Box', props: { label: 'string', extra: 'string' }, events: ['press'], container: true, styleHooks: { accent: 'color' } })`,
      `export function Box(props: { readonly label?: string; readonly extra?: string; readonly onPress?: () => void; readonly attrs?: Record<string, unknown>; readonly style?: Record<string, unknown>; readonly className?: string; readonly children?: any }) {`,
      `  return <div {...(props.attrs ?? {})} style={props.style as any} className={props.className} onClick={props.onPress}><span>{props.label}</span>{props.extra ? <em>{props.extra}</em> : null}{props.children}</div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'crash', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Crash', props: {}, events: [] })`,
      `export function Crash(): never { throw new Error('boom-render') }`,
      ''
    ].join('\n')
  )
  writeFileSync(
    join(root, 'parts', 'input', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Input', props: { value: 'string' }, events: ['change'] })`,
      `export function Input(props: { readonly value?: string; readonly onChange?: (v: string) => void; readonly attrs?: Record<string, unknown> }) {`,
      `  return <input {...(props.attrs ?? {})} value={props.value ?? ''} onChange={(e) => props.onChange?.(e.target.value)} />`,
      `}`,
      ''
    ].join('\n')
  )

  // Matrix of pages covering every node layer in the specification.
  writeFileSync(
    join(root, 'pages', 'layer-matrix.json'),
    JSON.stringify({
      id: 'layer-matrix',
      route: '/',
      root: {
        id: 'matrix-root',
        part: 'box',
        context: 'theme-ctx',
        props: { label: 'StaticProp' },
        data: { testid: 'root-box' },
        children: [
          // bind + on + aria + data + style (with styleHook) + motion
          {
            id: 'interactive-node',
            part: 'box',
            bind: {
              label: { store: 'app-state', select: 'title' },
              extra: { store: 'app-state', select: 'clicks' }
            },
            aria: { label: 'Interactive Box' },
            data: { testid: 'interactive-box' },
            style: { accent: '#0055ff', padding: 8 },
            motion: { preset: 'fade-in' },
            on: {
              press: {
                steps: [{ set: { store: 'app-state', select: 'clicks' }, value: 42 }]
              }
            }
          },
          // slots (fragment)
          {
            id: 'slotted-node',
            part: '',
            fragment: 'slot-box',
            slots: {
              content: {
                id: 'slot-inner',
                part: 'box',
                props: { label: 'SlottedContent' },
                data: { testid: 'slotted-inner' }
              }
            }
          },
          // template (list)
          {
            id: 'list-node',
            part: 'box',
            data: { testid: 'list-box' },
            template: { rows: { store: 'app-state', select: 'items' }, itemKey: 'id' },
            children: [
              {
                id: 'list-item',
                part: 'box',
                props: { label: { $item: 'label' } },
                data: { item: { $item: 'id' } }
              }
            ]
          },
          // when (conditional)
          {
            id: 'cond-shown',
            part: 'box',
            when: { store: 'app-state', select: 'visible' },
            props: { label: 'CondVisible' },
            data: { testid: 'cond-shown' }
          },
          {
            id: 'cond-hidden',
            part: 'box',
            when: { $not: { store: 'app-state', select: 'visible' } },
            props: { label: 'CondHidden' },
            data: { testid: 'cond-hidden' }
          },
          // hooks
          {
            id: 'hook-node',
            part: 'box',
            hooks: [{ use: 'greeting', as: 'greet', args: { who: 'Tianshu' } }],
            bind: { label: { hook: 'greet', field: 'text' } },
            data: { testid: 'hook-box' }
          },
          // state (part-scoped store)
          {
            id: 'part-state-node',
            part: 'box',
            bind: { label: { store: 'local-state', select: 'localCount' } },
            data: { testid: 'part-state-box' }
          },
          // boundary
          {
            id: 'boundary-node',
            part: 'crash',
            boundary: { fallbackText: 'RecoveredByBoundary' }
          },
          // form
          {
            id: 'form-node',
            part: 'box',
            form: { model: 'profile' },
            data: { testid: 'form-box' },
            children: [
              {
                id: 'name-field',
                part: 'input',
                field: 'name',
                data: { testid: 'form-name-input' }
              }
            ]
          },
          // context consumer
          {
            id: 'ctx-consumer',
            part: 'box',
            bind: { label: { context: 'theme-ctx', field: 'theme' } },
            data: { testid: 'ctx-box' }
          }
        ]
      }
    })
  )
  return root
}

describe('node layer matrix emission determinism and rendered DOM verification', () => {
  it('produces byte-stable generated output and expected DOM across all node layers', async () => {
    const root = createLayerMatrixProject()
    const project = await scanProject(root)
    /**
     * Register a custom motion layer emitter to exercise plugin layer extension alongside built-in
     * layers.
     */
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, {
      name: 'test-motion',
      layerEmitters: [
        {
          name: 'motion',
          beforeRender(_ctx, state, node) {
            if (node.motion !== undefined) {
              state.extraAttrs.set('data-motion', String(node.motion.preset ?? 'on'))
            }
          }
        }
      ]
    })

    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /** Deterministic output snapshot check across two independent emit runs. */
    const outDir = join(root, '.generated')
    const firstMap = reactTarget.emit(project, graph, { outDir, dev: false })
    const secondMap = createReactTarget().emit(project, graph, { outDir, dev: false })
    expect([...firstMap.entries()]).toEqual([...secondMap.entries()])

    // Write generated files to disk for real Chromium DOM verification.
    generate(project, graph, { outDir, dev: false }, reactTarget)
    writeFileSync(
      join(root, 'index.html'),
      `<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>\n`
    )
    writeFileSync(
      join(root, 'main.tsx'),
      `import { createRoot } from 'react-dom/client'\nimport { Page_layer_matrix } from './.generated/pages/layer-matrix.tsx'\ncreateRoot(document.getElementById('root')!).render(<Page_layer_matrix />)\n`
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
      await page.waitForFunction(() => Boolean(document.querySelector('[data-testid="root-box"]')))

      // Trigger `on` click event layer to verify store write updates bound DOM.
      await page.click('[data-testid="interactive-box"]')
      await page.waitForFunction(
        () => document.querySelector('[data-testid="interactive-box"] em')?.textContent === '42'
      )

      const dom = await page.evaluate(() => {
        const listItems: string[] = []
        for (const el of document.querySelectorAll('[data-testid="list-box"] [data-item]')) {
          listItems.push(`${el.getAttribute('data-item')}:${el.textContent}`)
        }
        return {
          rootText: document.querySelector('[data-testid="root-box"] > span')?.textContent,
          interactiveLabel: document.querySelector('[data-testid="interactive-box"] > span')
            ?.textContent,
          interactiveClicks: document.querySelector('[data-testid="interactive-box"] em')
            ?.textContent,
          ariaLabel: document
            .querySelector('[data-testid="interactive-box"]')
            ?.getAttribute('aria-label'),
          motionAttr: document
            .querySelector('[data-testid="interactive-box"]')
            ?.getAttribute('data-motion'),
          accentVar: (
            document.querySelector('[data-testid="interactive-box"]') as HTMLElement | null
          )?.style.getPropertyValue('--accent'),
          slottedText: document.querySelector('[data-testid="slotted-inner"]')?.textContent,
          listItems,
          condShown: document.querySelector('[data-testid="cond-shown"]')?.textContent,
          condHidden: document.querySelector('[data-testid="cond-hidden"]'),
          hookText: document.querySelector('[data-testid="hook-box"]')?.textContent,
          partStateText: document.querySelector('[data-testid="part-state-box"]')?.textContent,
          boundaryFallback: document.body.textContent?.includes('RecoveredByBoundary'),
          formInputValue: (
            document.querySelector('[data-testid="form-name-input"]') as HTMLInputElement | null
          )?.value,
          ctxText: document.querySelector('[data-testid="ctx-box"]')?.textContent
        }
      })

      expect(dom.rootText).toBe('StaticProp')
      expect(dom.interactiveLabel).toBe('BoundTitle')
      expect(dom.interactiveClicks).toBe('42')
      expect(dom.ariaLabel).toBe('Interactive Box')
      expect(dom.motionAttr).toBe('fade-in')
      expect(dom.accentVar).toBe('#0055ff')
      expect(dom.slottedText).toBe('SlottedContent')
      expect(dom.listItems).toEqual(['a:Alpha', 'b:Beta'])
      expect(dom.condShown).toBe('CondVisible')
      expect(dom.condHidden).toBeNull()
      expect(dom.hookText).toBe('Hello Tianshu')
      expect(dom.partStateText).toBe('7')
      expect(dom.boundaryFallback).toBe(true)
      expect(dom.formInputValue).toBe('Ada')
      expect(dom.ctxText).toBe('warm')
    } finally {
      await browser.close()
      await server.close()
    }
  }, 30000)
})
