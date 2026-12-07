import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode, checkProject, scanProject } from '../src/index.ts'
import { featurePlugin } from './helpers/flow-fixture.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a baseline project for contract-check assertions. */
function createCheckProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-check-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'parts', 'card'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'chk' }))
  // A local plugin provides the `toast` Feature the effect declares.
  for (const [rel, text] of Object.entries(featurePlugin('ui', ['toast']))) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./plugins/ui'] })\n`
  )
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { items: [], filter: 'all' }\n`
  )
  writeFileSync(
    join(root, 'stores', 'audit.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { last: '' }\n`
  )
  writeFileSync(
    join(root, 'resources', 'orders-api.ts'),
    `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'fetchOrders' }, reads: ['list'], paginate: { defaultSize: 10, resetPageOn: ['orders.filter'] } })\nexport async function fetchOrders() { return [] }\n`
  )
  writeFileSync(
    join(root, 'effects', 'sync-orders.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runSync', reads: ['orders'], writes: ['orders'], resources: ['orders-api'], features: ['toast'] })\nexport async function runSync(ctx: any) { const cur = ctx.stores.orders.get(); await ctx.resources['orders-api'].list(); ctx.stores.orders.setField('items', cur.items); ctx.features.toast.info('ok') }\n`
  )
  writeFileSync(
    join(root, 'parts', 'card', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Card', props: {}, events: [] })\nexport function Card() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'c1', part: 'card' } })
  )
  return root
}

describe('checkProject contract rules', () => {
  it('passes cleanly when declarations match effect and part usage', async () => {
    /** Valid project root. */
    const root = createCheckProject()
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Contract check findings. */
    const findings = checkProject(project)
    expect(findings).toEqual([])
  })

  it('reports 3 errors for undeclared store write, direct resource import, and undeclared feature use', async () => {
    /** Project with 3 contract violations injected into the effect module. */
    const root = createCheckProject()
    writeFileSync(
      join(root, 'effects', 'sync-orders.ts'),
      [
        `import { defineEffect } from '@migaia/part-host'`,
        `import { fetchOrders } from '../resources/orders-api.ts'`,
        `export default defineEffect({ run: 'runSync', reads: ['orders'], writes: [], resources: ['orders-api'], features: [] })`,
        `export async function runSync(ctx: any) {`,
        `  void fetchOrders`,
        `  await ctx.resources['orders-api'].list()`,
        `  ctx.stores.orders.setField('items', [])`,
        `  ctx.features.toast.info('undeclared')`,
        `}`,
        ''
      ].join('\n')
    )
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Error findings reported for `effects/sync-orders.ts`. */
    const errors = checkProject(project).filter(
      (f) => f.level === 'error' && f.path === 'effects/sync-orders.ts'
    )
    expect(errors).toHaveLength(3)
    expect(errors.some((e) => e.message.includes('imports "../resources/orders-api.ts"'))).toBe(
      true
    )
    expect(eHas(errors, 'writes store "orders"')).toBe(true)
    expect(eHas(errors, 'uses feature "toast"')).toBe(true)
  })

  it('reports warnings when declared reads, writes, resources, or features are unused', async () => {
    /** Project where effect stops using a declared read, resource, and feature. */
    const root = createCheckProject()
    writeFileSync(
      join(root, 'effects', 'sync-orders.ts'),
      [
        `import { defineEffect } from '@migaia/part-host'`,
        `export default defineEffect({ run: 'runSync', reads: ['audit'], writes: ['orders'], resources: ['orders-api'], features: ['toast'] })`,
        `export async function runSync(ctx: any) {`,
        `  ctx.stores.orders.setField('items', [])`,
        `}`,
        ''
      ].join('\n')
    )
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Warning findings reported for unused declarations. */
    const warnings = checkProject(project).filter(
      (f) => f.level === 'warning' && f.path === 'effects/sync-orders.ts'
    )
    expect(warnings.some((w) => w.message.includes('read of store "audit"'))).toBe(true)
    expect(warnings.some((w) => w.message.includes('resource "orders-api"'))).toBe(true)
    expect(warnings.some((w) => w.message.includes('feature "toast"'))).toBe(true)
  })

  it('reports an error when a part component directly imports a store module', async () => {
    /** Project where a part directly imports a store module. */
    const root = createCheckProject()
    writeFileSync(
      join(root, 'parts', 'card', 'index.tsx'),
      [
        `import { definePart } from '@migaia/part-host'`,
        `import { initial } from '../../stores/orders.ts'`,
        `export default definePart({ component: 'Card', props: {}, events: [] })`,
        `export function Card() { return String(initial.filter) }`,
        ''
      ].join('\n')
    )
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Error findings on the part file. */
    const errors = checkProject(project).filter(
      (f) => f.level === 'error' && f.path === 'parts/card/index.tsx'
    )
    expect(errors.length).toBeGreaterThan(0)
    expect(errors[0].message).toContain('stores/orders.ts')
  })

  it('reports errors when resource paginate.resetPageOn references an unknown store or missing store field', async () => {
    /** Project whose resource paginate.resetPageOn names both a missing store and missing field. */
    const root = createCheckProject()
    writeFileSync(
      join(root, 'resources', 'orders-api.ts'),
      `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'fetchOrders' }, reads: ['list'], paginate: { defaultSize: 10, resetPageOn: ['missing-store.q', 'orders.noSuchField'] } })\nexport async function fetchOrders() { return [] }\n`
    )
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Error findings on the resource module. */
    const errors = checkProject(project).filter(
      (f) => f.level === 'error' && f.path === 'resources/orders-api.ts'
    )
    expect(errors).toHaveLength(2)
    expect(
      errors.some(
        (e) =>
          e.message.includes(HostErrorCode.UNIT_NOT_FOUND) && e.message.includes('missing-store')
      )
    ).toBe(true)
    expect(
      errors.some(
        (e) => e.message.includes(HostErrorCode.UNIT_NOT_FOUND) && e.message.includes('noSuchField')
      )
    ).toBe(true)
  })
  it('reports GENERIC_EFFECT_CONTEXT when an effect uses generic IEffectContext alongside generated types', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-host-generic-ctx-'))
    try {
      mkdirSync(join(dir, 'effects'), { recursive: true })
      mkdirSync(join(dir, '.generated'), { recursive: true })
      writeFileSync(
        join(dir, 'part.project.json'),
        JSON.stringify({ org: 'acme', project: 'demo' })
      )
      writeFileSync(
        join(dir, '.generated', 'project-types.d.ts'),
        'export type IProjectEffectContext<K extends string> = { readonly kind: K }\n'
      )
      writeFileSync(
        join(dir, 'effects', 'sample.ts'),
        `import { defineEffect, type IEffectContext } from '@migaia/part-host'
export function run(ctx: IEffectContext) { return ctx.detail }
export default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })
`
      )
      const project = await scanProject(dir)
      const findings = checkProject(project)
      expect(findings.some((f) => f.code === HostErrorCode.GENERIC_EFFECT_CONTEXT)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

/** Checks whether any finding message contains `needle`. */
function eHas(findings: readonly { readonly message: string }[], needle: string): boolean {
  return findings.some((f) => f.message.includes(needle))
}
