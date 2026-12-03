/**
 * Unit tests for canonical shared owners in `@migaia/part-host`:
 *
 * - Message catalog extraction & collision-safe `collectProjectMessageTables` /
 *   `expandLocalizedMessageRef`;
 * - Declarative `part.config.ts` boot-entry resolver (`resolveProjectBootConfig` /
 *   `resolveProjectBootConfigOrThrow`);
 * - Shared `scan -> graph -> check -> generate` pipeline (`generateProject`).
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  collectProjectMessageTables,
  expandLocalizedMessageRef,
  extractUnitMessageCatalogs,
  generateProject,
  HostErrorCode,
  resolveProjectBootConfig,
  resolveProjectBootConfigOrThrow,
  scanProject,
  type IGenerateTarget
} from '../src/index.ts'

/** Temporary fixture directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a map of relative files into a fresh temporary directory and returns its root path. */
function makeFixture(files: Readonly<Record<string, string>>): string {
  /** Created temp project directory. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-canonical-'))
  tempDirs.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, 'utf8')
  }
  return root
}

describe('canonical message catalog extraction & collision safety', () => {
  it('extracts per-unit catalogs and eliminates silent bare-key collisions across message units', async () => {
    /** Project declaring two message units that share bare key `title` plus distinct keys. */
    const root = makeFixture({
      'part.project.json': JSON.stringify({ org: 'acme', project: 'msg-collision' }),
      'messages/orders.ts': [
        "import { defineMessages } from '@migaia/part-host'",
        "export default defineMessages({ defaultLocale: 'zh', catalogs: 'orderCatalogs' })",
        'export const orderCatalogs = {',
        "  zh: { title: '订单列表', uniqueOrders: '仅订单' },",
        "  en: { title: 'Orders List', uniqueOrders: 'Orders Only' }",
        '} as const'
      ].join('\n'),
      'messages/admin.ts': [
        "import { defineMessages } from '@migaia/part-host'",
        "export default defineMessages({ defaultLocale: 'zh', catalogs: 'adminCatalogs' })",
        'export const adminCatalogs = {',
        "  zh: { title: '平台管理', uniqueAdmin: '仅管理' },",
        "  en: { title: 'Platform Admin', uniqueAdmin: 'Admin Only' }",
        '} as const'
      ].join('\n')
    })

    const project = await scanProject(root)
    const ordersUnit = project.units.get('messages:orders')
    expect(ordersUnit).toBeDefined()
    expect(extractUnitMessageCatalogs(ordersUnit!)).toEqual({
      zh: { title: '订单列表', uniqueOrders: '仅订单' },
      en: { title: 'Orders List', uniqueOrders: 'Orders Only' }
    })

    const tables = collectProjectMessageTables(project)
    // Collided bare key `title` must NOT silently return whichever unit iterated last.
    expect(tables.collidedKeys.has('title')).toBe(true)
    expect(tables.zh.title).toBeUndefined()
    expect(tables.en.title).toBeUndefined()
    // Qualified keys always resolve accurately without collision.
    expect(tables.zh['orders:title']).toBe('订单列表')
    expect(tables.en['orders:title']).toBe('Orders List')
    expect(tables.zh['admin:title']).toBe('平台管理')
    expect(tables.en['admin:title']).toBe('Platform Admin')
    // Non-colliding bare keys continue to resolve cleanly.
    expect(tables.zh.uniqueOrders).toBe('仅订单')
    expect(tables.en.uniqueAdmin).toBe('Admin Only')

    // `$t` expansion resolves qualified collided keys and rejects ambiguous bare key.
    expect(expandLocalizedMessageRef({ $t: 'orders:title' }, tables)).toEqual({
      zh: '订单列表',
      en: 'Orders List'
    })
    expect(expandLocalizedMessageRef({ $t: 'admin:title' }, tables)).toEqual({
      zh: '平台管理',
      en: 'Platform Admin'
    })
    expect(expandLocalizedMessageRef({ $t: 'title' }, tables)).toBeUndefined()
    expect(expandLocalizedMessageRef({ $t: 'uniqueOrders' }, tables)).toEqual({
      zh: '仅订单',
      en: 'Orders Only'
    })
  })
})

describe('canonical boot-entry validation & resolver', () => {
  it('resolves valid mirrors and hooks and names specific entry and reason on every invalid entry', async () => {
    /** Project exercising both valid and malformed `part.config.ts` boot entries. */
    const root = makeFixture({
      'part.project.json': JSON.stringify({ org: 'acme', project: 'boot-resolve-test' }),
      'stores/app-state.ts': [
        "import { defineStore } from '@migaia/part-host'",
        "export default defineStore({ initial: 'initial' })",
        'export const initial = { items: [] }'
      ].join('\n'),
      'stores/page-only.ts': [
        "import { defineStore } from '@migaia/part-host'",
        "export default defineStore({ initial: 'initial', scope: 'page' })",
        'export const initial = { draft: "" }'
      ].join('\n'),
      'resources/api.ts': [
        "import { defineResource } from '@migaia/part-host'",
        'export async function list() { return [] }',
        "export default defineResource({ operations: { list: 'list' }, reads: ['list'] })"
      ].join('\n'),
      'helpers/boot.ts': [
        "import { defineHelper } from '@migaia/part-host'",
        'export default defineHelper({})',
        'export function startApp(): void {}'
      ].join('\n'),
      'part.config.ts': [
        "import { defineProjectConfig } from '@migaia/part-host'",
        'export default defineProjectConfig({',
        '  boot: {',
        '    mirrors: [',
        "      { resource: 'api.list', store: 'app-state', field: 'items' },",
        "      { resource: 'malformed-no-dot', store: 'page-only', field: 'draft' }",
        '    ],',
        '    hooks: [',
        "      { helper: 'boot', run: 'startApp', stores: ['app-state'], readers: ['api'] },",
        "      { helper: 'boot', run: 'missingFn', i18n: true, stores: ['page-only'] }",
        '    ]',
        '  }',
        '})'
      ].join('\n')
    })

    const project = await scanProject(root)
    const resolved = resolveProjectBootConfig(project)
    expect(resolved.mirrors).toHaveLength(1)
    expect(resolved.mirrors[0]).toMatchObject({
      resourceId: 'api',
      readOp: 'list',
      canonicalStoreId: 'app-state'
    })
    expect(resolved.hooks).toHaveLength(1)
    expect(resolved.hooks[0]).toMatchObject({
      i18n: false,
      stores: [{ storeId: 'app-state', canonicalStoreId: 'app-state' }],
      readers: [{ resourceId: 'api', readOps: ['list'] }]
    })

    const messages = resolved.errors.map((e) => e.message)
    expect(
      messages.some((m) => m.includes('boot.mirrors[1]') && m.includes('malformed-no-dot'))
    ).toBe(true)
    expect(messages.some((m) => m.includes('boot.mirrors[1]') && m.includes('scope "page"'))).toBe(
      true
    )
    expect(messages.some((m) => m.includes('boot.hooks[1]') && m.includes('missingFn'))).toBe(true)
    expect(messages.some((m) => m.includes('boot.hooks[1]') && m.includes('scope "page"'))).toBe(
      true
    )

    expect(() => resolveProjectBootConfigOrThrow(project)).toThrowError(/boot\.mirrors\[1\]/)
  })
})

describe('canonical generateProject pipeline', () => {
  it('runs scan -> graph -> check -> generate and enforces errors consistently', async () => {
    /** Minimal valid project for pipeline execution. */
    const root = makeFixture({
      'part.project.json': JSON.stringify({ org: 'acme', project: 'pipeline-demo' }),
      'stores/counter.ts': [
        "import { defineStore } from '@migaia/part-host'",
        "export default defineStore({ initial: 'initial' })",
        'export const initial = { count: 0 }'
      ].join('\n'),
      'parts/box/index.tsx': [
        "import { definePart } from '@migaia/part-host'",
        "export default definePart({ component: 'Box', props: { title: 'string' }, events: [] })",
        'export function Box() { return null }'
      ].join('\n'),
      'pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'root', part: 'box', bind: { title: { store: 'counter', select: 'count' } } }
      })
    })
    /** Minimal stub target writing a single generated marker file. */
    const stubTarget: IGenerateTarget = {
      name: 'stub',
      emit: (_project, _graph, opts) => new Map([[join(opts.outDir, 'app.tsx'), 'export {}\n']])
    }
    const outDir = join(root, '.generated')
    const checkOnlyRes = await generateProject({ projectDir: root, checkOnly: true })
    expect(checkOnlyRes.ok).toBe(true)
    expect(checkOnlyRes.written).toEqual([])
    expect(existsSync(join(outDir, 'app.tsx'))).toBe(false)

    const genRes = await generateProject({
      projectDir: root,
      outDir,
      target: stubTarget,
      dev: false
    })
    expect(genRes.ok).toBe(true)
    expect(genRes.written).toEqual([join(outDir, 'app.tsx')])
    expect(existsSync(join(outDir, 'app.tsx'))).toBe(true)

    // Broken page referencing unknown part fails cleanly or throws coded METADATA_PROBLEMS.
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', route: '/', root: { id: 'root', part: 'does-not-exist' } }),
      'utf8'
    )
    const softFail = await generateProject({
      projectDir: root,
      outDir,
      target: stubTarget,
      throwOnError: false
    })
    expect(softFail.ok).toBe(false)
    expect(softFail.errors.length).toBeGreaterThan(0)
    await expect(
      generateProject({ projectDir: root, outDir, target: stubTarget })
    ).rejects.toMatchObject({
      source: 'part.host',
      code: HostErrorCode.METADATA_PROBLEMS
    })
  })
})
