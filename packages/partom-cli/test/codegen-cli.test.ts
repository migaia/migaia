import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { main } from '../src/cli.ts'
import { PartCliErrorCode } from '../src/error-code.ts'
import { extractPartToDir } from '../src/extract.ts'
import { executeMcpTool } from '../src/mcp.ts'
import { generateProjectSkill } from '../src/skill-gen.ts'

/** Demo orders-app project root used to verify localized material titles in CLI/MCP outputs. */
const ORDERS_APP_DIR = resolve(import.meta.dirname, '../../../examples/orders-app')

/** Temp directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a minimal valid Tianshu project for CLI tests. */
function makeSampleProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-cli-test-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'demo' }))
  writeFileSync(
    join(root, 'stores', 'counter.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { count: 0 }\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'root-box', part: 'box', bind: { title: { store: 'counter', select: 'count' } } }
    })
  )
  return root
}

describe('@migaia/partom-cli Tianshu commands', () => {
  it('runs check, generate, graph, usage, edit, doctor, skill, extract, and MCP tool dispatch', async () => {
    /** Temporary project directory. */
    const root = makeSampleProject()
    /** Output directory for codegen. */
    const outDir = join(root, '.generated')

    expect(await main(['check', '--project', root])).toBe(0)
    expect(await main(['doctor', '--project', root])).toBe(0)
    expect(await main(['generate', '--project', root, '--out', outDir])).toBe(0)
    expect(existsSync(join(outDir, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(outDir, 'pages', 'home.tsx'))).toBe(true)
    expect(await main(['graph', 'overview', '--project', root])).toBe(0)
    expect(await main(['usage', 'store:counter', '--project', root])).toBe(0)

    // Edit command adds a child node
    expect(
      await main([
        'edit',
        'add-node',
        JSON.stringify({ parentId: 'root-box', page: 'home', node: { id: 'c1', part: 'box' } }),
        '--project',
        root
      ])
    ).toBe(0)
    expect(
      JSON.parse(readFileSync(join(root, 'pages', 'home.json'), 'utf8')).root.children
    ).toHaveLength(1)

    // MCP tool dispatch works directly
    /** MCP graph overview response. */
    const mcpOverview = (await executeMcpTool(root, 'graph_overview', {})) as {
      readonly surfaces?: { readonly pages?: readonly string[] }
    }
    expect(mcpOverview.surfaces?.pages).toEqual(['home'])

    // Skill markdown generation
    /** Generated project SKILL.md contents. */
    const skillMd = await generateProjectSkill(root)
    expect(skillMd).toContain('partom check')
    expect(skillMd).toContain('acme/demo')

    // Component extract produces a definePart unit importing `@migaia/part-host`
    /** Source component file to extract. */
    const srcComp = join(root, 'raw-badge.tsx')
    writeFileSync(
      srcComp,
      `export function RawBadge(props: { label: string; onClick?: () => void }) { return null }\n`
    )
    /** Extracted part output directory. */
    const extractedDir = join(root, 'parts', 'raw-badge')
    /** Extract outcome. */
    const extracted = extractPartToDir(srcComp, extractedDir)
    expect(readFileSync(extracted.outputFile, 'utf8')).toContain("from '@migaia/part-host'")
  })

  it('exposes localized material titles and descriptions across MCP overview, find, catalog, store, node, trace, and impact', async () => {
    /** Overview returned by `graph_overview` MCP tool. */
    const overview = (await executeMcpTool(ORDERS_APP_DIR, 'graph_overview', {})) as {
      readonly points: Readonly<
        Record<string, readonly { readonly id: string; readonly title?: unknown }[]>
      >
    }
    expect(overview.points.store?.find((s) => s.id === 'filters')?.title).toEqual({
      zh: '筛选条件',
      en: 'Order Filters'
    })
    expect(overview.points.model?.find((m) => m.id === 'order-draft')?.title).toEqual({
      zh: '订单草稿',
      en: 'Order Draft'
    })

    /** Search by localized zh title via `graph_find`. */
    const found = (await executeMcpTool(ORDERS_APP_DIR, 'graph_find', {
      query: '履约工作台状态'
    })) as {
      readonly items: readonly { readonly address: string; readonly title?: unknown }[]
    }
    expect(found.items.find((i) => i.address === 'store:fulfillment-state')?.title).toEqual({
      zh: '履约工作台状态',
      en: 'Fulfillment Workspace State'
    })

    /** Unit catalog via `catalog_units`. */
    const catalog = (await executeMcpTool(ORDERS_APP_DIR, 'catalog_units', {
      kind: 'derive'
    })) as {
      readonly items: readonly { readonly address: string; readonly title?: unknown }[]
    }
    expect(catalog.items.find((i) => i.address === 'derive:order-stats')?.title).toEqual({
      zh: '订单统计汇总',
      en: 'Order Summary Stats'
    })

    /** Targeted `graph_store`, `graph_node`, `graph_trace`, and `graph_impact` MCP tools. */
    const storeRes = (await executeMcpTool(ORDERS_APP_DIR, 'graph_store', {
      address: 'store:filters'
    })) as { readonly node: { readonly title?: unknown } }
    expect(storeRes.node.title).toEqual({ zh: '筛选条件', en: 'Order Filters' })

    const nodeRes = (await executeMcpTool(ORDERS_APP_DIR, 'graph_node', {
      address: 'node:orders/filter'
    })) as {
      readonly reads: readonly {
        readonly target: { readonly id: string; readonly title?: unknown }
      }[]
    }
    expect(nodeRes.reads.find((r) => r.target.id === 'filters')?.target.title).toEqual({
      zh: '筛选条件',
      en: 'Order Filters'
    })

    const traceRes = (await executeMcpTool(ORDERS_APP_DIR, 'graph_trace', {
      address: 'node:orders/filter#on.change'
    })) as {
      readonly mutatedStores: readonly { readonly id: string; readonly title?: unknown }[]
    }
    expect(traceRes.mutatedStores.find((s) => s.id === 'filters')?.title).toEqual({
      zh: '筛选条件',
      en: 'Order Filters'
    })

    const impactRes = (await executeMcpTool(ORDERS_APP_DIR, 'graph_impact', {
      address: 'store:filters'
    })) as { readonly target: { readonly title?: unknown } }
    expect(impactRes.target.title).toEqual({ zh: '筛选条件', en: 'Order Filters' })
  })

  it('resolves `partom graph trace reload` and `partom graph node table` and returns coded USAGE_INVALID instead of printing undefined', async () => {
    /** Captured stdout lines from `main(...)`. */
    const stdoutLines: string[] = []
    /** Captured stderr lines from `main(...)`. */
    const stderrLines: string[] = []
    const logSpy = vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      stdoutLines.push(String(msg))
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation((msg: unknown) => {
      stderrLines.push(String(msg))
    })
    try {
      // Unambiguous shorthand node id: `partom graph node table`
      expect(await main(['graph', 'node', 'table', '--project', ORDERS_APP_DIR])).toBe(0)
      const tableOut = JSON.parse(stdoutLines.pop() ?? 'null') as {
        readonly node?: { readonly key?: string }
        readonly part?: { readonly id?: string }
      }
      expect(tableOut.node?.key).toBe('node:orders/table')
      expect(tableOut.part?.id).toBe('data-table')

      // Unambiguous shorthand event node id: `partom graph trace reload`
      expect(await main(['graph', 'trace', 'reload', '--project', ORDERS_APP_DIR])).toBe(0)
      const reloadOut = JSON.parse(stdoutLines.pop() ?? 'null') as {
        readonly trigger?: { readonly node?: { readonly key?: string }; readonly event?: string }
        readonly effects?: readonly { readonly effect?: { readonly id?: string } }[]
      }
      expect(reloadOut.trigger?.node?.key).toBe('node:orders/reload')
      expect(reloadOut.trigger?.event).toBe('press')
      expect(reloadOut.effects?.some((e) => e.effect?.id === 'load-orders')).toBe(true)

      // Canonical address forms work identically.
      expect(
        await main(['graph', 'trace', 'node:orders/reload#on.press', '--project', ORDERS_APP_DIR])
      ).toBe(0)
      const canonicalOut = JSON.parse(stdoutLines.pop() ?? 'null') as {
        readonly trigger?: { readonly event?: string }
      }
      expect(canonicalOut.trigger?.event).toBe('press')

      // Missing / unknown targets return exit 2 with coded `part.cli` `USAGE_INVALID` explaining expected arguments.
      expect(await main(['graph', 'node', 'does-not-exist', '--project', ORDERS_APP_DIR])).toBe(2)
      const missingNodeErr = JSON.parse(stderrLines.pop() ?? '{}') as {
        readonly error?: {
          readonly source?: string
          readonly code?: string
          readonly message?: string
        }
      }
      expect(missingNodeErr.error?.source).toBe('part.cli')
      expect(missingNodeErr.error?.code).toBe(PartCliErrorCode.usageInvalid)
      expect(missingNodeErr.error?.message).toContain('partom graph node <page> <nodeId>')

      expect(await main(['graph', 'trace', '--project', ORDERS_APP_DIR])).toBe(2)
      const missingTraceErr = JSON.parse(stderrLines.pop() ?? '{}') as {
        readonly error?: {
          readonly source?: string
          readonly code?: string
          readonly message?: string
        }
      }
      expect(missingTraceErr.error?.source).toBe('part.cli')
      expect(missingTraceErr.error?.code).toBe(PartCliErrorCode.usageInvalid)
      expect(missingTraceErr.error?.message).toContain('partom graph trace <page> <nodeId> <event>')
    } finally {
      logSpy.mockRestore()
      errSpy.mockRestore()
    }
  })
})
