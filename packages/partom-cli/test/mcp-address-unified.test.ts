/**
 * Unified MCP `address` argument contract tests, `examples/product-admin` I/O contract coverage,
 * and three real end-to-end agent dogfooding tasks executed solely via `partom mcp`.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeMcpTool, MCP_TOOL_DEFS } from '../src/mcp.ts'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** Canonical `examples/product-admin` directory. */
const PRODUCT_ADMIN_DIR = join(REPO_ROOT, 'examples/product-admin')

/** Legacy per-kind argument names removed from MCP tool input schemas. */
const FORBIDDEN_LEGACY_ARGS = new Set([
  'part',
  'store',
  'resource',
  'context',
  'page',
  'node',
  'event',
  'target',
  'scope',
  'kind',
  'id',
  'from'
])

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Clones `examples/product-admin` and sibling `examples/ui-lib` into a disposable directory. */
function cloneProductAdmin(): string {
  /** Outer temp directory preserving `../ui-lib` relative library path. */
  const outer = mkdtempSync(join(tmpdir(), 'partom-dogfood-'))
  tempDirs.push(outer)
  /** Cloned `product-admin` project root. */
  const projRoot = join(outer, 'product-admin')
  cpSync(PRODUCT_ADMIN_DIR, projRoot, {
    recursive: true,
    filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
  })
  cpSync(join(REPO_ROOT, 'examples/ui-lib'), join(outer, 'ui-lib'), {
    recursive: true,
    filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
  })
  return projRoot
}

describe('unified MCP address contract & product-admin I/O coverage', () => {
  it('declares address on every targeted MCP tool with zero legacy per-kind argument names', () => {
    /** Every MCP tool targeting a graph entity or unit. */
    const targetedTools = new Set([
      'contract_get',
      'graph_node',
      'graph_part',
      'graph_store',
      'graph_resource',
      'graph_context',
      'graph_event',
      'graph_trace',
      'graph_impact',
      'project_check',
      'edit_node',
      'edit_unit_config',
      'create_unit',
      'remove_unit',
      'rename'
    ])
    for (const def of MCP_TOOL_DEFS) {
      const props = (def.inputSchema.properties ?? {}) as Record<string, unknown>
      for (const propName of Object.keys(props)) {
        if (def.name === 'graph_find' || def.name === 'catalog_units') {
          if (propName === 'kind') continue
        }
        expect(FORBIDDEN_LEGACY_ARGS.has(propName)).toBe(false)
      }
      if (targetedTools.has(def.name)) {
        expect(props.address).toBeDefined()
      }
    }
  })

  it('calls every targeted MCP read/check tool with only address and proves non-empty I/O for every product-admin effect and resource', async () => {
    /** Read-only queries run directly on canonical `examples/product-admin`. */
    const partRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_part', {
      address: 'part:shadcn:button'
    })) as { readonly part: { readonly id: string } }
    expect(partRes.part.id).toBe('shadcn:button')

    const storeRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_store', {
      address: 'store:orders-view'
    })) as { readonly store: string }
    expect(storeRes.store).toBe('store:orders-view')

    const resourceRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_resource', {
      address: 'resource:dashboard-api'
    })) as { readonly resource: { readonly id: string } }
    expect(resourceRes.resource.id).toBe('dashboard-api')

    const contextRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_context', {
      address: 'context:operator-prefs'
    })) as { readonly context: { readonly id: string } }
    expect(contextRes.context.id).toBe('operator-prefs')

    const nodeRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_node', {
      address: 'node:orders/order-status'
    })) as { readonly node: { readonly id: string } }
    expect(nodeRes.node.id).toBe('orders/order-status')

    const eventRes = await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_event', {
      address: 'node:orders/orders-status-filter#on.change'
    })
    expect(eventRes).toBeDefined()

    const traceRes = await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_trace', {
      address: 'node:orders/orders-status-filter#on.change'
    })
    expect(traceRes).toBeDefined()

    const impactRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'graph_impact', {
      address: 'store:orders-view'
    })) as { readonly directCount: number }
    expect(impactRes.directCount).toBeGreaterThan(0)

    const checkRes = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'project_check', {
      address: 'effect:order-actions'
    })) as { readonly ok: boolean }
    expect(checkRes.ok).toBe(true)

    // Verify `contract_get` returns non-empty input & result schemas for EVERY effect in `examples/product-admin`.
    const effects = [
      'admin-actions',
      'category-actions',
      'category-details',
      'order-actions',
      'product-actions',
      'product-dialog-actions',
      'product-save-action',
      'product-tray-actions',
      'sku-actions',
      'spu-actions'
    ]
    for (const id of effects) {
      const schema = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'contract_get', {
        address: `effect:${id}`
      })) as {
        readonly io: {
          readonly input: { readonly properties?: Record<string, unknown> }
          readonly result: { readonly properties?: Record<string, unknown> }
        }
      }
      expect(Object.keys(schema.io.input.properties ?? {}).length).toBeGreaterThan(0)
      expect(Object.keys(schema.io.result.properties ?? {}).length).toBeGreaterThan(0)
    }

    // Verify `contract_get` returns non-empty input & output schemas for EVERY resource operation;
    // a stream takes no input, so it names its kind and only its event payload is checked.
    const resources = ['categories-api', 'dashboard-api', 'orders-api', 'products-api']
    for (const id of resources) {
      const schema = (await executeMcpTool(PRODUCT_ADMIN_DIR, 'contract_get', {
        address: `resource:${id}`
      })) as {
        readonly io: {
          readonly operations: Record<
            string,
            {
              readonly opKind: string
              readonly input: { readonly properties?: Record<string, unknown> }
              readonly output: { readonly properties?: Record<string, unknown> }
            }
          >
        }
      }
      const ops = Object.values(schema.io.operations)
      expect(ops.length).toBeGreaterThan(0)
      if (id === 'orders-api') expect(schema.io.operations.events?.opKind).toBe('stream')
      for (const op of ops) {
        expect(['read', 'write', 'stream']).toContain(op.opKind)
        if (op.opKind !== 'stream')
          expect(Object.keys(op.input.properties ?? {}).length).toBeGreaterThan(0)
        expect(Object.keys(op.output.properties ?? {}).length).toBeGreaterThan(0)
      }
    }
  })

  it('completes 3 real agent dogfooding tasks using only MCP tools on a cloned product-admin', async () => {
    /** Isolated disposable clone of `examples/product-admin`. */
    const projRoot = cloneProductAdmin()

    // Task 1: Rename orders status filter store (`store:orders-view` -> `store:orders-filter-state`) and all references.
    const findOrders = (await executeMcpTool(projRoot, 'graph_find', {
      query: 'orders-view'
    })) as { readonly items: readonly { readonly address: string }[] }
    expect(findOrders.items.some((i) => i.address === 'store:orders-view')).toBe(true)

    const renameDry = (await executeMcpTool(projRoot, 'rename', {
      address: 'store:orders-view',
      to: 'store:orders-filter-state',
      dryRun: true
    })) as { readonly dryRun: boolean; readonly diffs: readonly { readonly file: string }[] }
    expect(renameDry.dryRun).toBe(true)
    expect(renameDry.diffs.length).toBeGreaterThan(0)

    const renameApplied = (await executeMcpTool(projRoot, 'rename', {
      address: 'store:orders-view',
      to: 'store:orders-filter-state'
    })) as { readonly ok: boolean }
    expect(renameApplied.ok).toBe(true)
    expect(readFileSync(join(projRoot, 'pages/orders.json'), 'utf8')).toContain(
      'orders-filter-state'
    )

    // Task 2: Add a resource with typed input/output (`resource:reports-api`) and use it from an effect (`effect:report-runner`).
    await executeMcpTool(projRoot, 'create_unit', {
      address: 'model:report-query',
      config: { fields: { range: { type: 'string', required: true } } }
    })
    await executeMcpTool(projRoot, 'create_unit', {
      address: 'model:report-result',
      config: { fields: { rows: { type: 'array' } } }
    })
    await executeMcpTool(projRoot, 'create_unit', {
      address: 'resource:reports-api',
      config: {
        operations: { list: 'listReports' },
        reads: ['list'],
        io: { list: { input: 'report-query', output: 'report-result' } }
      }
    })
    await executeMcpTool(projRoot, 'create_unit', {
      address: 'effect:report-runner',
      config: {
        input: 'report-query',
        result: 'report-result',
        reads: [],
        writes: [],
        resources: ['reports-api']
      }
    })
    expect(existsSync(join(projRoot, 'resources/reports-api.ts'))).toBe(true)
    expect(existsSync(join(projRoot, 'effects/report-runner.ts'))).toBe(true)
    const reportContract = (await executeMcpTool(projRoot, 'contract_get', {
      address: 'resource:reports-api'
    })) as {
      readonly io: {
        readonly operations: { readonly list: { readonly input: { readonly title: string } } }
      }
    }
    expect(reportContract.io.operations.list.input.title).toBe('report-query')

    // Task 3: Investigate dashboard chart data path using only MCP (`graph_find` -> `graph_resource` -> `contract_get`).
    const dashHits = (await executeMcpTool(projRoot, 'graph_find', {
      query: 'dashboard'
    })) as { readonly items: readonly { readonly address: string }[] }
    expect(dashHits.items.some((i) => i.address === 'resource:dashboard-api')).toBe(true)
    const dashRes = (await executeMcpTool(projRoot, 'graph_resource', {
      address: 'resource:dashboard-api'
    })) as { readonly resource: { readonly id: string }; readonly nodes: readonly unknown[] }
    expect(dashRes.resource.id).toBe('dashboard-api')
    expect(dashRes.nodes.length).toBeGreaterThan(0)
  }, 45_000)
})
