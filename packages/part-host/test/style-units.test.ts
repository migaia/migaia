/**
 * Styles are metadata: a style unit declares the rules of one component (corners, shadows, colours,
 * states), agents read and change it by address, the graph tells which nodes it styles, and the
 * stylesheet is generated from the units.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  buildUnitContractSchema,
  checkProject,
  createUnit,
  executeEditCommand,
  findInProject,
  HostErrorCode,
  queryImpact,
  renderStyleCss,
  scanProject
} from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Style unit source declaring `config`. */
function style(config: unknown): string {
  return `import { defineStyle } from '@migaia/part-host'\nexport default defineStyle(${JSON.stringify(config)})\n`
}

/** Project using plugin \`kit\`, which styles buttons and cards, plus `files`. */
function project(files: Readonly<Record<string, string>> = {}): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'style-units-'))
  roots.push(root)
  const all = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'demo' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./kit'], strictMetadata: true })\n`,
    'kit/plugin.json': JSON.stringify({ name: 'kit' }),
    'kit/parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport function Box() { return null }\nexport default definePart({ component: 'Box', props: { className: 'string' } })\n`,
    'kit/styles/card.ts': style({
      title: { zh: '卡片', en: 'Card' },
      order: 20,
      rules: {
        '.ts-card': { 'border-radius': 'var(--r-panel)', height: ['100vh', '100dvh'] },
        '@media (max-width: 767px)': { '.ts-card': { padding: '8px' } }
      }
    }),
    'kit/styles/button.ts': style({
      title: { zh: '按钮', en: 'Button' },
      order: 10,
      rules: { '.ts-btn': { color: 'red' }, '.ts-btn:hover': { color: 'blue' } }
    }),
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'r', part: 'kit:box', className: 'ts-card gap-2' }
    }),
    ...files
  }
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

describe('style units', () => {
  it('are read by address with their rules, and found by name', async () => {
    const scanned = await scanProject(project())
    const contract = buildUnitContractSchema(scanned, buildGraph(scanned), 'style:kit:card')
    expect(contract.config).toMatchObject({
      rules: { '.ts-card': { height: ['100vh', '100dvh'] } }
    })
    expect(findInProject(scanned, { query: 'button' }).items.map((item) => item.address)).toContain(
      'style:kit:button'
    )
  })

  it('know the nodes they style', async () => {
    const scanned = await scanProject(project())
    const impact = queryImpact(buildGraph(scanned), 'style:kit:card')
    expect(impact?.direct.map((entry) => entry.unit.key)).toEqual(['node:home/r'])
  })

  it('become a stylesheet in their declared order', async () => {
    const scanned = await scanProject(project())
    const css = renderStyleCss([...scanned.units.values()])
    expect(css.indexOf('.ts-btn')).toBeLessThan(css.indexOf('.ts-card'))
    expect(css).toContain(
      '.ts-card {\n  border-radius: var(--r-panel);\n  height: 100vh;\n  height: 100dvh;\n}'
    )
    expect(css).toContain('@media (max-width: 767px) {\n  .ts-card {\n    padding: 8px;\n  }\n}')
  })

  it('let a project restyle a component but not write loose CSS', async () => {
    /** Raw CSS findings of a project with style rules `rules`. */
    const raw = async (rules: unknown) =>
      checkProject(
        await scanProject(
          project({ 'styles/brand.ts': style({ title: { zh: '品牌', en: 'Brand' }, rules }) })
        ),
        { strict: true }
      ).filter((finding) => finding.code === HostErrorCode.THEME_RAW_CSS)
    expect(await raw({ '.ts-card': { 'border-radius': '4px' } })).toEqual([])
    expect(await raw({ '.ts-card:hover': { 'border-radius': '4px' } })).toEqual([])
    expect(await raw({ '.my-own': { color: 'red' } })).toHaveLength(1)
    expect(await raw({ '.ts-card': { color: 'red !important' } })).toHaveLength(1)
  })

  it('are created and changed with the unit commands', async () => {
    const root = project()
    createUnit(root, {
      kind: 'style',
      id: 'brand',
      config: { title: { zh: '品牌', en: 'Brand' }, rules: { '.ts-btn': { color: 'green' } } }
    })
    expect(existsSync(join(root, 'styles/brand.ts'))).toBe(true)
    executeEditCommand(root, 'set-unit-config', {
      kind: 'style',
      id: 'brand',
      config: { rules: { '.ts-btn': { color: 'teal' } } },
      merge: true
    })
    expect(readFileSync(join(root, 'styles/brand.ts'), 'utf8')).toContain('teal')
    expect((await scanProject(root)).units.has('style:brand')).toBe(true)
  })
})
