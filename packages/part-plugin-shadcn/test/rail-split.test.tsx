/**
 * The console rail is composed in metadata. Its brand row needs the Tianshu mark as its own leaf
 * (`shadcn:mark`), and its tenant switch needs the up-down chevrons glyph from `shadcn:icon`. Theme
 * classes on a composed shadcn button keep the type of the bare buttons they replace.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { ShadcnIcon } from '../src/parts/icon/index.tsx'
import markPart, { ShadcnMark } from '../src/parts/mark/index.tsx'

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'rail-split-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'rail' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

describe('rail split', () => {
  it('declares shadcn:mark as a clean escape leaf with size and class props', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    expect([
      [...project.units.values()].some((unit) => unit.id === 'shadcn:mark'),
      findings.filter((finding) => finding.address === 'part:shadcn:mark').map((f) => f.message),
      Object.keys(markPart.props).sort()
    ]).toEqual([true, [], ['className', 'size', 'testId']])
  })

  it('draws the mark as a hidden svg of the given size, 20 by default', () => {
    expect([
      renderToStaticMarkup(h(ShadcnMark, {})),
      renderToStaticMarkup(h(ShadcnMark, { size: 28, className: 'shrink-0' }))
    ]).toEqual([
      expect.stringMatching(
        /^<svg[^>]*data-slot="mark"[^>]*width="20" height="20"[^>]*aria-hidden="true"/
      ),
      expect.stringMatching(/^<svg[^>]*width="28" height="28"[^>]*class="shrink-0"/)
    ])
  })

  it('draws the chevrons glyph', () => {
    expect(renderToStaticMarkup(h(ShadcnIcon, { name: 'chevrons' }))).toMatch(
      /^<svg[^>]*data-slot="icon"/
    )
  })

  it('keeps the tenant switch on the rail font, not the button text-sm font-medium', () => {
    /** Theme rule of the tenant switch. */
    const rule = /\n\.ts-tenant-switch \{([^}]*)\}/.exec(
      readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8')
    )?.[1]
    expect([
      rule?.includes('font-size: inherit;'),
      rule?.includes('font-weight: inherit;')
    ]).toEqual([true, true])
  })

  it('keeps ts-btn buttons on the theme weight, not the button font-medium', () => {
    /** Theme rule of the base ts button. */
    const rule = /\n\.ts-btn \{([^}]*)\}/.exec(
      readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8')
    )?.[1]
    expect(rule?.includes('font-weight: inherit;')).toBe(true)
  })
})
