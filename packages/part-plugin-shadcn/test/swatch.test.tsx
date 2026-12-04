/**
 * `shadcn:swatch` is a decorative colour chip whose fill comes from its `color` prop. Metadata
 * cannot bind inline styles, so the console token table composes this leaf next to the colour value
 * text instead of a wrapper part.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { ShadcnSwatch } from '../src/parts/swatch/index.tsx'

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'swatch-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'chips' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

describe('swatch', () => {
  it('is a clean escape leaf', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    expect([...project.units.values()].some((unit) => unit.id === 'shadcn:swatch')).toBe(true)
    expect(
      findings
        .filter((finding) => finding.address === 'part:shadcn:swatch')
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('fills a hidden chip with the colour and keeps root styles', () => {
    /** Swatch markup. */
    const html = renderToStaticMarkup(
      h(ShadcnSwatch, { color: '#0f0', className: 'size-4', style: { margin: '1px' } })
    )
    expect(html).toMatch(/^<span[^>]*data-slot="swatch"/)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toMatch(
      /style="[^"]*margin:1px[^"]*background:#0f0|style="[^"]*background:#0f0[^"]*margin:1px/
    )
    expect(html).toMatch(/class="[^"]*size-4/)
  })
})
