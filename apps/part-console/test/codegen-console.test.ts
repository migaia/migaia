import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { afterEach, describe, expect, it } from 'vitest'

/** Canonical root directory of the console metadata project. */
const CONSOLE_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/** Temporary project directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Extracts the `<library>` namespace prefix from a namespaced unit id (or `'local'`). */
function libraryNamespaceOf(id: string): string {
  const colon = id.indexOf(':')
  return colon > 0 ? id.slice(0, colon) : 'local'
}

describe('console multi-library metadata scan & audit (apps/part-console)', () => {
  it('groups multi-library materials, audits usage, and keeps workbench:* absent from console', async () => {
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

    /** Scanned console baseline project via canonical `@migaia/part-host`. */
    const consoleProject = await scanProject(CONSOLE_METADATA_ROOT)
    /** Registered library namespaces across console part units. */
    const libraries = new Set<string>()
    for (const unit of consoleProject.units.values()) {
      if (unit.kind !== 'part') continue
      libraries.add(unit.source ?? libraryNamespaceOf(unit.id))
    }
    expect([...libraries]).toContain('shadcn')
    expect([...libraries]).toContain('layout')
    expect([...libraries]).toContain('studio')
    expect([...libraries]).toContain('router')
    expect([...libraries]).not.toContain('workbench')

    /** Scanned synthetic billing project and its capability graph. */
    const billingProject = await scanProject(projectRoot)
    const billingGraph = buildGraph(billingProject)
    const billingFindings = checkProject(billingProject)
    expect(billingProject.info.org).toBe('acme')
    expect(billingProject.info.project).toBe('billing')
    expect(billingGraph.problems).toEqual([])
    expect(billingFindings.filter((f) => f.level === 'error')).toEqual([])

    /** Count of page-node instances grouped by `<library>` namespace. */
    const usage: Record<string, number> = {}
    for (const edge of billingGraph.edges) {
      if (edge.type !== 'instance-of' || edge.from.startsWith('node:fragment:')) continue
      const partId = edge.to.startsWith('part:') ? edge.to.slice('part:'.length) : edge.to
      const lib = libraryNamespaceOf(partId)
      usage[lib] = (usage[lib] ?? 0) + 1
    }
    expect(usage).toEqual({ layout: 1, shadcn: 1, enterprise: 1 })
  })
})
