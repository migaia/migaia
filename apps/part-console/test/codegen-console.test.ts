import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleMaterialInspector } from '../src/codegen-console.ts'

/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('ConsoleMaterialInspector (apps/part-console)', () => {
  it('groups multi-library materials, audits usage, and keeps studio:* isolated from console', async () => {
    /** Synthetic tenant project using `layout:*`, `shadcn:*`, and a custom local part. */
    const projectRoot = mkdtempSync(join(tmpdir(), 'part-console-audit-'))
    tempDirs.push(projectRoot)
    mkdirSync(join(projectRoot, 'pages'), { recursive: true })
    mkdirSync(join(projectRoot, 'parts', 'invoice-table'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'billing' })
    )
    writeFileSync(
      join(projectRoot, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout', 'shadcn'] })\n`
    )
    writeFileSync(
      join(projectRoot, 'parts', 'invoice-table', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport function InvoiceTable() { return null }\nexport default definePart({ library: 'enterprise', component: 'InvoiceTable', props: {} })\n`
    )
    writeFileSync(
      join(projectRoot, 'pages', 'invoices.json'),
      JSON.stringify({
        id: 'invoices',
        root: {
          id: 'shell',
          part: 'layout:shell-grid',
          children: [
            { id: 'create-btn', part: 'shadcn:button', props: { label: 'New' } },
            { id: 'invoice-table', part: 'enterprise:invoice-table', props: {} }
          ]
        }
      })
    )

    /** Console material inspector over the console metadata project. */
    const inspector = await ConsoleMaterialInspector.open()
    /** Registered library namespaces. */
    const libraries = inspector.listByLibrary().map((group) => group.library)
    expect(libraries).toContain('shadcn')
    expect(libraries).toContain('layout')
    expect(libraries).toContain('workbench')
    expect(libraries).toContain('router')
    expect(libraries).not.toContain('studio')

    /** Audit report for the billing project. */
    const report = await inspector.inspectProject(projectRoot)
    expect(report.org).toBe('acme')
    expect(report.project).toBe('billing')
    expect(report.problems).toEqual([])
    expect(report.libraryUsage).toEqual({ layout: 1, shadcn: 1, enterprise: 1 })
  })
})
