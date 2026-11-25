import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { definePartLibraryPlugin } from '@migaia/part-host/sdk'
import { afterEach, describe, expect, it } from 'vitest'
import { ConsoleMaterialInspector } from '../src/codegen-console.ts'

/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('ConsoleMaterialInspector (apps/part-console)', () => {
  it('groups multi-library materials, audits usage, and keeps studio:* isolated from console', async () => {
    /** Example third-party UI library plugin proving multi-library extensibility (`antd:*`). */
    const antdPlugin = definePartLibraryPlugin({
      name: 'part-antd-sample',
      definitions: [
        {
          id: 'antd:table',
          kind: 'part',
          moduleSpecifier: 'antd',
          config: {
            kind: 'part',
            library: 'antd',
            component: 'Table',
            props: { dataSource: 'array' },
            events: []
          }
        }
      ]
    })

    /** Synthetic tenant project using `layout:*`, `shadcn:*`, and `antd:*`. */
    const projectRoot = mkdtempSync(join(tmpdir(), 'part-console-audit-'))
    tempDirs.push(projectRoot)
    mkdirSync(join(projectRoot, 'pages'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'billing' })
    )
    writeFileSync(
      join(projectRoot, 'pages', 'invoices.json'),
      JSON.stringify({
        id: 'invoices',
        root: {
          id: 'shell',
          part: 'layout:shell',
          children: [
            { id: 'create-btn', part: 'shadcn:button', props: { label: 'New' } },
            { id: 'invoice-table', part: 'antd:table', props: {} }
          ]
        }
      })
    )

    /** Console material inspector with custom `antd` library plugin registered. */
    const inspector = await ConsoleMaterialInspector.open([antdPlugin])
    try {
      /** Registered library namespaces. */
      const libraries = inspector.listByLibrary().map((group) => group.library)
      expect(libraries).toContain('dom')
      expect(libraries).toContain('shadcn')
      expect(libraries).toContain('layout')
      expect(libraries).toContain('workbench')
      expect(libraries).toContain('antd')
      expect(libraries).not.toContain('studio')

      /** Audit report for the billing project. */
      const report = inspector.inspectProject(projectRoot)
      expect(report.org).toBe('acme')
      expect(report.project).toBe('billing')
      expect(report.problems).toEqual([])
      expect(report.libraryUsage).toEqual({ layout: 1, shadcn: 1, antd: 1 })
    } finally {
      await inspector.dispose()
    }
  })
})
