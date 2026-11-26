/**
 * Acceptance tests for `@migaia/part-plugin-hooks-ahooks`: verifies using an ahooks hook in a
 * node's `hooks` layer, binding its result to props, calling its actions from an event chain, and
 * excluding unused hooks from production bundles.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { build as viteBuild } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  scanProject,
  type IGenerateTarget
} from '@migaia/part-host'
import { useBoolean } from '../src/hooks/use-boolean.ts'

/** Minimal JSDOM environment bundle for mounting React hook components. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly cleanup: () => void
}

/** Workspace require scoped to load JSDOM without changing package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []
/** Active DOM harnesses cleaned up after each test. */
const activeHarnesses: IDomHarness[] = []

afterEach(() => {
  while (activeHarnesses.length > 0) activeHarnesses.pop()?.cleanup()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Loads the built `reactTarget` from `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built React target module URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported target module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Creates an isolated JSDOM harness for interactive React hook execution. */
function createDomHarness(): IDomHarness {
  /** JSDOM constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: Window & typeof globalThis
    }
  }
  /** Isolated browser window. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Previous globals restored on cleanup. */
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Mount container. */
  const container = dom.window.document.getElementById('root') as HTMLDivElement
  /** React 19 root. */
  const root = createRoot(container)
  return {
    container,
    root,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      dom.window.close()
      Object.assign(globalThis, {
        window: prev.window,
        document: prev.document,
        HTMLElement: prev.HTMLElement,
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  }
}

/** Test component mirroring the generated `useBoolean` hook + bound prop + event-chain action. */
function GeneratedBooleanHookNode() {
  /** Hook instance declared by the node's `hooks` layer (`use-boolean` as `flag`). */
  const hookFlag = useBoolean({ initial: false })
  return createElement(
    'div',
    null,
    createElement('span', { 'data-testid': 'hook-value' }, String(hookFlag.value)),
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'btn-toggle',
        onClick: () => {
          hookFlag.toggle()
        }
      },
      'Toggle'
    ),
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'btn-true',
        onClick: () => {
          hookFlag.setTrue()
        }
      },
      'Set True'
    ),
    createElement(
      'button',
      {
        type: 'button',
        'data-testid': 'btn-false',
        onClick: () => {
          hookFlag.setFalse()
        }
      },
      'Set False'
    )
  )
}

describe('generated ahooks hook usage, event-chain actions, and tree-shaking', () => {
  it('generates hook binding + event-chain action call and excludes unused ahooks from production bundle', async () => {
    /** Temporary project using only `hooks-ahooks:use-boolean`. */
    const projectDir = mkdtempSync(join(tmpdir(), 'part-ahooks-gen-'))
    tempDirs.push(projectDir)
    /** Workspace plugin roots for shadcn and hooks-ahooks. */
    const shadcnPlugin = resolve(import.meta.dirname, '../../part-plugin-shadcn')
    const ahooksPlugin = resolve(import.meta.dirname, '..')

    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'ahooks-demo' })
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${JSON.stringify([shadcnPlugin, ahooksPlugin])} })\n`
    )
    mkdirSync(join(projectDir, 'pages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'pages', 'toggle.json'),
      JSON.stringify(
        {
          id: 'toggle',
          route: '/',
          root: {
            id: 'toggle-btn',
            part: 'shadcn:button',
            hooks: [{ use: 'hooks-ahooks:use-boolean', as: 'flag', args: { initial: false } }],
            props: { label: 'Toggle Flag' },
            bind: { disabled: { hook: 'flag', field: 'value' } },
            on: {
              press: {
                steps: [{ hook: 'flag', action: 'toggle' }]
              }
            }
          }
        },
        null,
        2
      )
    )

    /** Scanned project and graph. */
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    /** Generate production page module into `.generated`. */
    const outDir = join(projectDir, '.generated')
    const target = await loadReactTarget()
    const emitted = target.emit(project, graph, { outDir, dev: false })
    generate(project, graph, { outDir, dev: false }, target)

    /** Generated TSX source for `toggle.tsx`. */
    const pageCode = emitted.get(join(outDir, 'pages', 'toggle.tsx')) ?? ''
    expect(pageCode).toContain('useBoolean')
    expect(pageCode).toContain('hook_flag?.value')
    expect(pageCode).toContain('hook_flag?.["toggle"]?.()')
    expect(pageCode).not.toContain('useWebSocket')
    expect(pageCode).not.toContain('useCountDown')
    expect(pageCode).not.toContain('useLocalStorageState')

    /** Bundle the generated page with Vite in production mode to confirm unused hooks are excluded. */
    const bundleResult = await viteBuild({
      root: projectDir,
      mode: 'production',
      logLevel: 'silent',
      resolve: {
        alias: {
          '@migaia/part-plugin-shadcn/parts/button': resolve(
            import.meta.dirname,
            '../../part-plugin-shadcn/dist/parts/button/index.js'
          ),
          '@migaia/part-plugin-hooks-ahooks/hooks/use-boolean': resolve(
            import.meta.dirname,
            '../dist/hooks/use-boolean.js'
          )
        }
      },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(outDir, 'pages', 'toggle.tsx'),
          formats: ['es'],
          fileName: 'toggle'
        },
        rollupOptions: {
          external: [
            /^react(\/.*)?$/,
            /^react-dom(\/.*)?$/,
            'ahooks',
            'lucide-react',
            'clsx',
            'class-variance-authority',
            /^@radix-ui\//,
            /^@migaia\/part-host(\/.*)?$/,
            /^@migaia\/part-runtime(\/.*)?$/,
            /^@migaia\/part-plugin-react(\/.*)?$/
          ]
        }
      }
    })
    /** Concatenated output bundle text. */
    const outputs = Array.isArray(bundleResult) ? bundleResult : [bundleResult]
    const bundledCode = outputs
      .flatMap((out) => ('output' in out ? out.output : []))
      .map((item) => ('code' in item ? item.code : ''))
      .join('\n')

    expect(bundledCode).toContain('useBoolean')
    expect(bundledCode).not.toContain('useWebSocket')
    expect(bundledCode).not.toContain('useCountDown')
    expect(bundledCode).not.toContain('useLocalStorageState')
    expect(bundledCode).not.toContain('useInterval')
    expect(bundledCode).not.toContain('useDebounce')
    expect(bundledCode).not.toContain('useThrottle')
  })

  it('updates bound values when ahooks actions are invoked interactively', () => {
    /** Isolated DOM harness for mounting `GeneratedBooleanHookNode`. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)

    act(() => {
      harness.root.render(createElement(GeneratedBooleanHookNode))
    })
    /** Bound value indicator element. */
    const valueEl = harness.container.querySelector('[data-testid="hook-value"]') as HTMLElement
    /** Action trigger buttons. */
    const toggleBtn = harness.container.querySelector(
      '[data-testid="btn-toggle"]'
    ) as HTMLButtonElement
    const trueBtn = harness.container.querySelector('[data-testid="btn-true"]') as HTMLButtonElement
    const falseBtn = harness.container.querySelector(
      '[data-testid="btn-false"]'
    ) as HTMLButtonElement

    expect(valueEl.textContent).toBe('false')
    act(() => {
      toggleBtn.click()
    })
    expect(valueEl.textContent).toBe('true')
    act(() => {
      falseBtn.click()
    })
    expect(valueEl.textContent).toBe('false')
    act(() => {
      trueBtn.click()
    })
    expect(valueEl.textContent).toBe('true')
  })
})
