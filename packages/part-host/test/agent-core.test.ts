/**
 * Acceptance tests for canonical addresses, exact loc, search, catalog, contracts, schema, and
 * edits.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  buildUnitContractSchema,
  catalogParts,
  catalogUnits,
  checkProject,
  createUnit,
  executeEditCommand,
  findInProject,
  formatAddress,
  generatePageJsonSchema,
  generateProjectTypes,
  HostErrorCode,
  parseAddress,
  rankSuggestions,
  removeUnit,
  renameAddress,
  resolveAddressOrThrow,
  runDryRunEdit,
  scanProject
} from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

/** Creates a temp directory registered for cleanup. */
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Writes a UTF-8 file inside `root`. */
function writeProjectFile(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/**
 * Seeds a self-contained project exercising stores, models, resources, effects, derives, themes,
 * parts, and pages.
 */
function seedAgentProject(root: string): void {
  writeProjectFile(
    root,
    'part.project.json',
    JSON.stringify({ org: 'acme', project: 'agent-core' })
  )
  writeProjectFile(
    root,
    'stores/orders-view.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { status: 'open', count: 0 }
export default defineStore({
  title: { zh: '订单视图状态', en: 'Orders View State' },
  description: { zh: '管理当前订单状态筛选与计数', en: 'Tracks active order view status and count' },
  initial: 'initial'
})
`
  )
  writeProjectFile(
    root,
    'stores/unused-store.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { flag: false }
export default defineStore({ initial: 'initial' })
`
  )
  writeProjectFile(
    root,
    'models/order-input.ts',
    `import { defineModel } from '@migaia/part-host'
export default defineModel({
  fields: {
    id: { type: 'string', required: true },
    status: { type: 'string' }
  }
})
`
  )
  writeProjectFile(
    root,
    'resources/orders.ts',
    `import { defineResource } from '@migaia/part-host'
export async function updateStatus() { return { ok: true } }
export default defineResource({
  operations: { updateStatus: 'updateStatus' },
  io: { updateStatus: { input: 'order-input', output: 'order-input', errors: ['ORDER_LOCKED'] } }
})
`
  )
  writeProjectFile(
    root,
    'errors/admin.ts',
    `import { defineErrors } from '@migaia/part-host'
export default defineErrors({
  source: 'acme.admin',
  codes: { ORDER_LOCKED: { severity: 'error', message: 'Order is locked' } }
})
`
  )
  writeProjectFile(
    root,
    'effects/order-actions.ts',
    `import { defineEffect } from '@migaia/part-host'
export async function run(ctx: any) {
  ctx.stores['orders-view'].setField('status', 'paid')
  await ctx.resources.orders.updateStatus(ctx.detail)
}
export default defineEffect({
  run: 'run',
  reads: ['orders-view'],
  writes: ['orders-view'],
  resources: ['orders'],
  input: 'order-input',
  raises: ['ORDER_LOCKED']
})
`
  )
  writeProjectFile(
    root,
    'themes/tianshu.ts',
    `import { defineTheme } from '@migaia/part-host'
export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: { '--background': 'oklch(0.17 0.02 260)', '--primary': 'oklch(0.83 0.12 85)' },
    light: { '--background': 'oklch(0.985 0.004 250)', '--primary': 'oklch(0.55 0.12 85)' }
  }
})
`
  )
  writeProjectFile(
    root,
    'parts/order-table.tsx',
    `import { definePart } from '@migaia/part-host'
export function OrderTable() { return null }
export default definePart({
  component: 'OrderTable',
  description: 'Displays order rows with status column',
  props: {
    rows: { type: 'arrayOf', item: { type: 'model', model: 'order-input' } },
    columns: 'array',
    extra: 'any',
    documentedAny: { type: 'any', reason: 'third-party opaque widget ref' }
  },
  events: ['select'],
  eventPayloads: { select: 'order-input' }
})
`
  )
  writeProjectFile(
    root,
    'pages/orders.json',
    `${JSON.stringify(
      {
        id: 'orders',
        route: '/orders',
        root: {
          id: 'orders-table',
          part: 'order-table',
          props: {
            columns: [
              { field: 'id', header: 'ID' },
              { field: 'status', header: 'Status' }
            ]
          },
          bind: {
            rows: { store: 'orders-view', select: 'status' }
          },
          on: {
            select: {
              steps: [{ effect: 'order-actions' }]
            }
          }
        }
      },
      null,
      2
    )}\n`
  )
}

describe('agent-first core: addresses, loc, find, catalog, contracts, schema, and edits', () => {
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it('parses and formats canonical addresses and ranks bounded same-kind suggestions', () => {
    const parsed = parseAddress('node:orders/orders-table#on.select')
    expect(parsed).toEqual({
      kind: 'node',
      id: 'orders/orders-table',
      pageId: 'orders',
      nodeId: 'orders-table',
      fragment: 'on.select'
    })
    expect(formatAddress(parsed)).toBe('node:orders/orders-table#on.select')

    const partProp = parseAddress('part:shadcn:button#prop.variant')
    expect(partProp.kind).toBe('part')
    expect(partProp.id).toBe('shadcn:button')
    expect(partProp.fragment).toBe('prop.variant')

    expect(() => parseAddress('bad-address')).toThrow()
    const ranked = rankSuggestions(
      'store:orders-vew',
      ['store:orders-view', 'store:unused-store'],
      5
    )
    expect(ranked[0]).toBe('store:orders-view')
  })

  it('indexes exact locations, searches columns/units, paginates catalog, and rejects unknown addresses', async () => {
    const root = makeTempDir('part-agent-loc-')
    seedAgentProject(root)

    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    // Exact loc on graph nodes & search results for column.
    const found = findInProject(project, { query: 'status column' })
    expect(found.items.some((i) => i.address === 'node:orders/orders-table#col.status')).toBe(true)
    const statusCol = found.items.find((i) => i.address === 'node:orders/orders-table#col.status')
    expect(statusCol?.loc.line).toBeGreaterThan(1)
    expect(statusCol?.loc.pointer).toBe('/root/props/columns/1')

    // Unknown address throws UNKNOWN_ADDRESS with suggestions.
    let caught: unknown
    try {
      resolveAddressOrThrow(project, graph, 'store:orders-vew')
    } catch (err) {
      caught = err
    }
    expect((caught as { code?: string }).code).toBe(HostErrorCode.UNKNOWN_ADDRESS)
    expect((caught as { suggestions?: string[] }).suggestions).toContain('store:orders-view')

    // Paginated catalog_parts & catalog_units.
    const partsPage = catalogParts(project, { limit: 1 })
    expect(partsPage.items).toHaveLength(1)
    expect(partsPage.total).toBe(1)

    const unitsPage1 = catalogUnits(project, { limit: 2 })
    expect(unitsPage1.items).toHaveLength(2)
    expect(unitsPage1.nextCursor).toBe('2')
    const unitsPage2 = catalogUnits(project, { limit: 2, cursor: unitsPage1.nextCursor })
    expect(unitsPage2.items.length).toBeGreaterThan(0)

    // Localized titles & descriptions are searchable via findInProject and exposed by catalogUnits.
    const zhFound = findInProject(project, { query: '订单视图状态' })
    expect(zhFound.items.find((i) => i.address === 'store:orders-view')).toMatchObject({
      address: 'store:orders-view',
      title: { zh: '订单视图状态', en: 'Orders View State' },
      description: {
        zh: '管理当前订单状态筛选与计数',
        en: 'Tracks active order view status and count'
      }
    })
    const storeCatalog = catalogUnits(project, { kind: 'store' })
    expect(storeCatalog.items.find((i) => i.address === 'store:orders-view')).toMatchObject({
      address: 'store:orders-view',
      title: { zh: '订单视图状态', en: 'Orders View State' }
    })
  })

  it('generates binding project types, unit contract JSON Schema, and per-project page JSON Schema', async () => {
    const root = makeTempDir('part-agent-types-')
    seedAgentProject(root)

    const project = await scanProject(root)
    const graph = buildGraph(project)

    // Binding types include store state type, resource op signature, and typed IProjectEffectContext.
    const dts = generateProjectTypes(project)
    expect(dts).toContain(
      'export type IProjectStoreState_orders_view = { readonly "status": string; readonly "count": number }'
    )
    expect(dts).toContain('IStoreHandle<IProjectStoreState_orders_view>')
    expect(dts).toContain('readonly detail: IProjectModel_order_input')

    // Unit contract JSON Schema exposes declared I/O.
    const effectContract = buildUnitContractSchema(project, graph, 'effect:order-actions')
    expect(effectContract.kind).toBe('effect')
    expect((effectContract.io as { reads: string[] }).reads).toContain('store:orders-view')

    // Page JSON Schema knows project part ids, store ids, and model ids.
    const pageSchema = generatePageJsonSchema(project)
    const defs = pageSchema.$defs as Record<
      string,
      { properties?: Record<string, { enum?: string[] }> }
    >
    expect(defs.PageNode.properties?.part.enum).toContain('order-table')
    // A page title is a literal or a message reference, as the page type allows.
    expect((pageSchema.properties as { title: unknown }).title).toEqual({
      anyOf: [
        { type: 'string' },
        {
          type: 'object',
          required: ['$t'],
          properties: { $t: { type: 'string' }, args: { type: 'object' } },
          additionalProperties: false
        }
      ]
    })

    // PROP_ANY_FORBIDDEN warning on undocumented `any`, but NOT on `documentedAny` with reason.
    const findings = checkProject(project, { scope: 'part:order-table' })
    expect(
      findings.some(
        (f) =>
          f.code === HostErrorCode.PROP_ANY_FORBIDDEN && f.address === 'part:order-table#prop.extra'
      )
    ).toBe(true)
    expect(findings.some((f) => f.address === 'part:order-table#prop.documentedAny')).toBe(false)
  })

  it('supports createUnit, dryRun diff+check, removeUnit refusal while referenced, and atomic rename', async () => {
    const root = makeTempDir('part-agent-edits-')
    seedAgentProject(root)

    // 1. dryRun createUnit returns added file diff + clean check without writing to disk.
    const dry = await runDryRunEdit(root, (tmp) =>
      createUnit(tmp, { kind: 'effect', id: 'new-action', config: { reads: ['orders-view'] } })
    )
    expect(dry.dryRun).toBe(true)
    expect(dry.diffs.some((d) => d.status === 'added' && d.file === 'effects/new-action.ts')).toBe(
      true
    )
    expect(existsSync(join(root, 'effects/new-action.ts'))).toBe(false)
    // The dry-run result names the file in the real project, not in the discarded copy.
    expect((dry.result as { readonly file: string }).file).toBe(join(root, 'effects/new-action.ts'))

    // 2. Real createUnit writes typed stub.
    const created = createUnit(root, {
      kind: 'effect',
      id: 'new-action',
      config: { reads: ['orders-view'], writes: [], resources: [] }
    })
    expect(existsSync(created.file)).toBe(true)
    expect(readFileSync(created.file, 'utf8')).toContain('IProjectEffectContext<"new-action">')

    // 3. removeUnit refuses while referenced (orders-view) with UNIT_REFERENCED, succeeds on unreferenced (unused-store).
    let refErr: unknown
    try {
      await removeUnit(root, 'store:orders-view')
    } catch (err) {
      refErr = err
    }
    expect((refErr as { code?: string }).code).toBe(HostErrorCode.UNIT_REFERENCED)
    expect(((refErr as { referrers?: string[] }).referrers ?? []).length).toBeGreaterThan(0)

    await removeUnit(root, 'store:unused-store')
    expect(existsSync(join(root, 'stores/unused-store.ts'))).toBe(false)

    // 4. Atomic rename updates file, pages, and effects, and checkProject stays error-free.
    const renamed = await renameAddress(root, 'store:orders-view', 'store:orders-state')
    expect(renamed.ok).toBe(true)
    expect(existsSync(join(root, 'stores/orders-state.ts'))).toBe(true)
    expect(existsSync(join(root, 'stores/orders-view.ts'))).toBe(false)

    const afterProject = await scanProject(root)
    const afterGraph = buildGraph(afterProject)
    expect(afterGraph.problems).toEqual([])
    const afterErrors = checkProject(afterProject).filter((f) => f.level === 'error')
    expect(afterErrors).toEqual([])

    // 5. Seed undeclared store read -> finding carries code, loc, and mechanical fix that clears it.
    writeProjectFile(
      root,
      'effects/new-action.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) { return ctx.stores['orders-state'].get() }
export default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })
`
    )
    const driftedProj = await scanProject(root)
    const driftFindings = checkProject(driftedProj, { scope: 'effect:new-action' }).filter(
      (f) => f.level === 'error'
    )
    expect(driftFindings).toHaveLength(1)
    expect(driftFindings[0].code).toBe(HostErrorCode.CONTRACT_DRIFT)
    expect(driftFindings[0].loc?.line).toBeGreaterThan(0)
    expect(driftFindings[0].fix).toBeDefined()

    // Apply mechanical fix -> finding disappears!
    executeEditCommand(root, driftFindings[0].fix!.command, driftFindings[0].fix!.payload)
    const fixedProj = await scanProject(root)
    const fixedErrors = checkProject(fixedProj, { scope: 'effect:new-action' }).filter(
      (f) => f.level === 'error'
    )
    expect(fixedErrors).toEqual([])
  })
})
