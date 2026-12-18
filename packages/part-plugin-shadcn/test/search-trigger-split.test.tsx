/**
 * The console search trigger is composed in metadata: a `shadcn:button` holding a `shadcn:icon`, a
 * `shadcn:text` placeholder and a `shadcn:kbd` shortcut. The button therefore accepts composed
 * children after its label, and the icon is its own leaf that names one glyph from a fixed list.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import buttonPart, { ShadcnButton } from '../src/parts/button/index.tsx'
import iconPart, { ShadcnIcon } from '../src/parts/icon/index.tsx'

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'search-split-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'split' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

describe('search trigger split', () => {
  it('declares shadcn:icon as a clean escape leaf', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    expect([...project.units.values()].some((unit) => unit.id === 'shadcn:icon')).toBe(true)
    expect(
      findings
        .filter((finding) => finding.address === 'part:shadcn:icon')
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('renders the named glyph as a hidden decorative svg', () => {
    /** Icon markup. */
    const html = renderToStaticMarkup(h(ShadcnIcon, { name: 'search', className: 'size-3.5' }))
    expect(html).toMatch(/^<svg[^>]*data-slot="icon"/)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toMatch(/class="[^"]*size-3\.5/)
  })

  it('renders nothing for a name outside the glyph list, prototype keys included', () => {
    expect(
      ['constructor', 'toString', 'missing'].map((name) =>
        renderToStaticMarkup(h(ShadcnIcon, { name }))
      )
    ).toEqual(['', '', ''])
  })

  it('offers only the glyphs metadata uses', () => {
    expect(iconPart.props.name).toEqual({
      type: 'string',
      options: [
        'search',
        'chevrons',
        'chevron-right',
        'close',
        'undo',
        'redo',
        'info',
        'plus',
        'trash',
        'back',
        'dashboard',
        'users',
        'sliders',
        'palette',
        'logic',
        'layout',
        'languages',
        'audit',
        'settings',
        'projects',
        'map',
        'box',
        'package',
        'database',
        'rocket',
        'history',
        'org',
        'user',
        'shield',
        'logout',
        'open',
        'panel'
      ]
    })
    expect(
      ['undo', 'redo'].map((name) =>
        renderToStaticMarkup(h(ShadcnIcon, { name })).startsWith('<svg')
      )
    ).toEqual([true, true])
  })

  it('renders composed children after the button label', () => {
    /** Button markup. */
    const html = renderToStaticMarkup(h(ShadcnButton, { label: 'Go' }, h('kbd', null, 'K')))
    expect(html).toMatch(/>Go<kbd>K<\/kbd><\/button>$/)
    expect((buttonPart as unknown as { container?: boolean }).container).toBe(true)
  })
})
