import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  compileProjectTailwindCss,
  emitProjectNodeStylesCss,
  expandNodeLayerClassTokens,
  generate,
  nodeStyleScopeClass,
  scanProject,
  type IGenerateTarget
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    /** Temporary project root being removed. */
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates an isolated temporary Tianshu project root with one leaf part. */
function createTempProject(): string {
  const dir = mkdtempSync(join(tmpdir(), 'part-host-node-styles-'))
  temps.push(dir)
  mkdirSync(join(dir, 'parts', 'box'), { recursive: true })
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', workspace: 'demo', project: 'responsive-demo' }),
    'utf8'
  )
  writeFileSync(
    join(dir, 'parts', 'box', 'index.tsx'),
    `import { definePart, type IRootProps } from '@migaia/part-host'
export function Box(props: IRootProps) { return <div {...(props.attrs as object)} /> }
export default definePart({ component: 'Box', props: {}, events: [], container: true })
`,
    'utf8'
  )
  return dir
}

/** Minimal stub `IGenerateTarget` emitting an `app.tsx` entry for testing `generate()`. */
const STUB_TARGET: IGenerateTarget = {
  name: 'stub',
  emit(_project, _graph, options) {
    return new Map([[join(options.outDir, 'app.tsx'), 'export function App() { return null }\n']])
  }
}

describe('responsive and states node metadata layers', () => {
  it('validates and emits deterministic @media and state CSS rules including theme breakpoint overrides', async () => {
    const root = createTempProject()
    mkdirSync(join(root, 'themes'), { recursive: true })
    writeFileSync(
      join(root, 'themes', 'brand.ts'),
      `import { defineTheme } from '@migaia/part-host'
export default defineTheme({
  default: 'dark',
  tokens: {
    dark: { '--bp-mobile': '600px' },
    light: { '--bp-mobile': '600px' }
  }
})
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'hero-grid',
          part: 'box',
          responsive: {
            mobile: {
              layout: { display: 'flex', direction: 'column', gap: '8px', padding: '12px' },
              style: { backgroundColor: 'var(--surface)' }
            },
            desktop: {
              layout: { display: 'grid', columns: '1fr 1fr', colSpan: 2, gap: '24px' }
            },
            tablet: {
              hidden: true
            }
          },
          states: {
            hover: { style: { borderColor: 'var(--accent)' } },
            focus: { style: { outlineWidth: '2px' } },
            disabled: { style: { opacity: '0.5' } },
            loading: { style: { pointerEvents: 'none' } },
            empty: { style: { minHeight: '120px' } }
          }
        }
      }),
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project)
    expect(findings.filter((f) => f.level === 'error')).toEqual([])

    const css = emitProjectNodeStylesCss(project)
    const scopeCls = nodeStyleScopeClass('home', 'hero-grid')
    expect(css).toContain('@media (max-width: 600px)')
    expect(css).toContain(`[data-node="home/hero-grid"], .${scopeCls}`)
    expect(css).toContain('flex-direction: column;')
    expect(css).toContain('background-color: var(--surface);')
    expect(css).toContain('grid-template-columns: 1fr 1fr;')
    // Breakpoint cell keys are placement classes now, not CSS declarations, so a grid layout
    // places its regions through one path.
    expect(css).not.toContain('grid-column')
    expect(expandNodeLayerClassTokens(project.pages[0].root)).toContain('lg:col-span-2')
    expect(css).toContain('display: none !important;')
    expect(css).toContain(':hover')
    expect(css).toContain('[data-preview-state="hover"]')
    expect(css).toContain(':focus-visible')
    expect(css).toContain('[aria-disabled="true"]')
    expect(css).toContain('[data-state="loading"]')
    expect(css).toContain('[data-preview-state="empty"]')

    const outDir = join(root, '.generated')
    const graph = buildGraph(project)
    generate(project, graph, { outDir, dev: true }, STUB_TARGET)
    expect(existsSync(join(outDir, 'node-styles.css'))).toBe(true)
    expect(readFileSync(join(outDir, 'app.tsx'), 'utf8')).toContain("import './node-styles.css'")
  })

  it('rejects invalid breakpoints, layout fields, and state names in checkProject', async () => {
    const root = createTempProject()
    writeFileSync(
      join(root, 'pages', 'bad.json'),
      JSON.stringify({
        id: 'bad',
        route: '/bad',
        root: {
          id: 'bad-node',
          part: 'box',
          responsive: {
            ultrawide: { hidden: true },
            mobile: { layout: { display: 'table', colSpan: 0 } }
          },
          states: {
            pressed: { style: { opacity: '0.8' } }
          }
        }
      }),
      'utf8'
    )

    const project = await scanProject(root)
    const findings = checkProject(project)
    const messages = findings.map((f) => f.message)
    expect(messages.some((m) => m.includes('unknown responsive breakpoint "ultrawide"'))).toBe(true)
    expect(messages.some((m) => m.includes('layout.display "table"'))).toBe(true)
    expect(messages.some((m) => m.includes('colSpan must be a positive integer'))).toBe(true)
    expect(messages.some((m) => m.includes('unknown node state "pressed"'))).toBe(true)
  })

  it('leaves projects without responsive or states layers completely untouched', async () => {
    const root = createTempProject()
    writeFileSync(
      join(root, 'pages', 'plain.json'),
      JSON.stringify({
        id: 'plain',
        route: '/',
        root: { id: 'plain-box', part: 'box' }
      }),
      'utf8'
    )

    const project = await scanProject(root)
    expect(emitProjectNodeStylesCss(project)).toBe('')
    const outDir = join(root, '.generated')
    generate(project, buildGraph(project), { outDir, dev: false }, STUB_TARGET)
    expect(existsSync(join(outDir, 'node-styles.css'))).toBe(false)
    expect(readFileSync(join(outDir, 'app.tsx'), 'utf8')).not.toContain('node-styles.css')
  })

  it('writes production node styles without dev markers or editor preview selectors', async () => {
    const root = createTempProject()
    writeFileSync(
      join(root, 'pages', 'shop.json'),
      JSON.stringify({
        id: 'shop',
        route: '/',
        root: {
          id: 'search',
          part: 'box',
          responsive: { mobile: { hidden: true } },
          states: { hover: { style: { opacity: '0.5' } } }
        }
      }),
      'utf8'
    )
    const project = await scanProject(root)
    const outDir = join(root, '.generated')
    generate(project, buildGraph(project), { outDir, dev: false }, STUB_TARGET)
    /** Production stylesheet as written. */
    const css = readFileSync(join(outDir, 'node-styles.css'), 'utf8')
    // Production markup carries only the scope class, so the rules match through it alone.
    expect(css).toContain(`.${nodeStyleScopeClass('shop', 'search')}:hover`)
    expect(css).toContain('display: none !important;')
    expect(css).not.toContain('data-node')
    expect(css).not.toContain('data-preview-state')
  })

  it('keeps the dev app module unchanged when the first state style appears', async () => {
    const root = createTempProject()
    /** Page file edited between the two generations. */
    const pageFile = join(root, 'pages', 'plain.json')
    writeFileSync(
      pageFile,
      JSON.stringify({ id: 'plain', route: '/', root: { id: 'plain-box', part: 'box' } }),
      'utf8'
    )
    const outDir = join(root, '.generated')
    const before = await scanProject(root)
    generate(before, buildGraph(before), { outDir, dev: true }, STUB_TARGET)
    writeFileSync(
      pageFile,
      JSON.stringify({
        id: 'plain',
        route: '/',
        root: { id: 'plain-box', part: 'box', states: { hover: { style: { opacity: '0.5' } } } }
      }),
      'utf8'
    )
    const after = await scanProject(root)
    /** Files the second generation rewrote. */
    const written = generate(after, buildGraph(after), { outDir, dev: true }, STUB_TARGET)
    // The app module exports the route table, which cannot hot-update: rewriting it reloads the
    // preview. Only the stylesheet may change.
    expect(written).toEqual([join(outDir, 'node-styles.css')])
    expect(readFileSync(join(outDir, 'node-styles.css'), 'utf8')).toContain(':hover')
  })

  it('expands and compiles Tailwind classes declared in node.responsive and node.states layers', async () => {
    const root = createTempProject()
    writeFileSync(
      join(root, 'pages', 'styled.json'),
      JSON.stringify({
        id: 'styled',
        route: '/',
        root: {
          id: 'stack',
          part: 'box',
          className: 'flex flex-row gap-6 items-center',
          responsive: {
            mobile: {
              className: 'flex-col',
              layout: { justify: 'between' }
            }
          },
          states: {
            hover: { className: 'opacity-50' }
          }
        }
      }),
      'utf8'
    )

    const project = await scanProject(root)
    expect(expandNodeLayerClassTokens(project.pages[0]!.root)).toEqual([
      'max-sm:flex-col',
      'hover:opacity-50'
    ])
    const nodeCss = emitProjectNodeStylesCss(project)
    expect(nodeCss).toContain('justify-content: space-between;')

    const twCss = await compileProjectTailwindCss({
      roots: [root],
      appendCss: nodeCss
    })
    expect(twCss).toContain('.gap-6')
    expect(twCss).toContain('.max-sm\\:flex-col')
    expect(twCss).toContain('.hover\\:opacity-50')
  })
})
