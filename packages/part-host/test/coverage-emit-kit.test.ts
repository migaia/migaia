import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildPropertyAccess,
  canonicalStoreId,
  contextEmitterOf,
  fileHeader,
  ident,
  Imports,
  isEventRef,
  isExternalSourceStore,
  noteDerivePageStores,
  notePageStore,
  requirePart,
  requireUnit,
  resourceEmitterOf,
  scopedStoresOfEffect,
  SelectorRegistry,
  spec,
  storeEmitterOf,
  storeScopeOf,
  type IPageEmitCtx
} from '../src/emit/kit.ts'
import { HostErrorCode } from '../src/error-code.ts'
import { createPluginRegistry, registerPlugin, type IPartPlugin } from '../src/plugin-registry.ts'
import { scanProject, type IProject } from '../src/scan.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes `files` (relative path to text) under a fresh temp root and returns the root. */
function writeTree(prefix: string, files: Readonly<Record<string, string>>): string {
  /** Fresh temp root. */
  const root = mkdtempSync(join(tmpdir(), prefix))
  temps.push(root)
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Store module source with `config` as the `defineStore` argument. */
function storeSource(config: string): string {
  return `import { defineStore } from '@migaia/part-host'\nexport default defineStore(${config})\nexport const initial = { a: 1 }\nexport const ext = { getState: () => ({}), setState: () => {}, subscribe: () => () => {} }\n`
}

/** Part module source rendering nothing. */
const PART_SOURCE = `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Badge', props: {}, events: [] })\nexport function Badge() { return null }\n`

/** Scans a project exercising each store scope, emitters, libraries and effect/derive reads. */
async function kitProject(): Promise<IProject> {
  /** Project root on disk. */
  const root = writeTree('part-kit-', {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'kit' }),
    'part.libs.lock.json': JSON.stringify({
      version: 1,
      libraries: {
        'lib-a': { path: './.part/libs/lib-a', version: '1.0.0', integrity: 'sha256-a' },
        'lib-b': { path: './.part/libs/lib-b', version: '1.0.0', integrity: 'sha256-b' }
      }
    }),
    'stores/app-store.ts': storeSource(`{ initial: 'initial' }`),
    'stores/page-store.ts': storeSource(`{ initial: 'initial', scope: 'page' }`),
    'stores/section-store.ts': storeSource(`{ initial: 'initial', scope: 'section' }`),
    'stores/ext-store.ts': storeSource(`{ source: 'ext', scope: 'page' }`),
    'stores/emit-store.ts': storeSource(`{ initial: 'initial', emit: 'custom' }`),
    'resources/plain-api.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'list' }, reads: ['list'] })\nexport async function list() { return [] }\n`,
    'resources/emit-api.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'list' }, reads: ['list'], emit: 'custom' })\nexport async function list() { return [] }\n`,
    'contexts/plain-ctx.ts': `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { a: { store: 'app-store', select: 'a' } } })\n`,
    'contexts/emit-ctx.ts': `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { a: { store: 'app-store', select: 'a' } }, emit: 'custom' })\n`,
    'effects/sync.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: ['page-store', 'app-store', 'section-store'], writes: ['page-store', 'app-store'] })\nexport async function run() {}\n`,
    'derives/flag.ts': `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['page-store.a', 'app-store.a'], compute: 'flag' })\nexport function flag(): boolean { return true }\n`,
    'parts/badge/index.tsx': PART_SOURCE,
    'pages/home.json': JSON.stringify({ id: 'home', route: '/', root: { id: 'r', part: 'badge' } }),
    '.part/libs/lib-a/part.project.json': JSON.stringify({
      org: 'acme',
      project: 'lib-a',
      library: 'tenant'
    }),
    '.part/libs/lib-a/stores/shared.ts': storeSource(`{ initial: 'initial' }`),
    '.part/libs/lib-a/parts/shared-badge/index.tsx': PART_SOURCE,
    '.part/libs/lib-b/part.project.json': JSON.stringify({
      org: 'acme',
      project: 'lib-b',
      library: 'tenant'
    }),
    '.part/libs/lib-b/stores/shared.ts': storeSource(`{ initial: 'initial' }`),
    '.part/libs/lib-b/parts/shared-badge/index.tsx': PART_SOURCE
  })
  return scanProject(root)
}

/** Returns `fn`'s thrown error (or fails when nothing is thrown). */
function thrown(fn: () => unknown): { readonly code?: string; readonly message: string } {
  try {
    fn()
  } catch (error) {
    return error as { readonly code?: string; readonly message: string }
  }
  throw new Error('expected a throw')
}

describe('emit kit string helpers', () => {
  it('builds identifiers, headers, event refs and property access chains', () => {
    expect(ident('shadcn:button-x')).toBe('shadcn_button_x')
    expect(isEventRef({ $event: true })).toBe(true)
    expect(isEventRef({ $event: 'value' })).toBe(true)
    expect(isEventRef({ other: 1 })).toBe(false)
    expect(isEventRef(null)).toBe(false)
    expect(isEventRef('$event')).toBe(false)
    expect(buildPropertyAccess('s', 'a.b-c.d', false)).toBe('s.a["b-c"].d')
    expect(buildPropertyAccess('s', 'a.b-c.d', true)).toBe('s.a?.["b-c"]?.d')
    expect(buildPropertyAccess('s', '1x', true)).toBe('s["1x"]')
    expect(buildPropertyAccess('s', '', true)).toBe('s')
  })

  it('prints imports grouped per module in insertion order', () => {
    /** Import collector under test. */
    const imports = new Imports()
    expect(imports.print()).toBe('')
    imports.add('react', 'useState')
    imports.add('./b.ts', 'b')
    imports.add('react', 'useMemo')
    imports.add('react', 'useState')
    expect(imports.print()).toBe(
      `import { useState, useMemo } from 'react'\nimport { b } from './b.ts'`
    )
  })

  it('hoists and reuses store and resource selectors', () => {
    /** Selector registry under test. */
    const selectors = new SelectorRegistry()
    /** First store selector name. */
    const first = selectors.storeField('orders', 'filter.status', 'IOrders')
    expect(first).toBe('sel_orders_filter_status')
    expect(selectors.storeField('orders', 'filter.status', 'IOrders')).toBe(first)
    /** Resource selector name. */
    const res = selectors.resourceField('data.items')
    expect(res).toBe('sel_res_data_items')
    expect(selectors.resourceField('data.items')).toBe(res)
    expect(selectors.declarations()).toEqual([
      'const sel_orders_filter_status = (s: IOrders) => s.filter.status',
      'const sel_res_data_items = (s: ISnapshot<any>) => s.data?.items'
    ])
  })
})

describe('spec', () => {
  it('keeps bare specifiers and relativizes absolute app paths', () => {
    expect(spec('/app/.generated/app.tsx', '@migaia/part-runtime')).toBe('@migaia/part-runtime')
    /** App root without any package manifest. */
    const root = writeTree('part-spec-app-', { 'x.txt': '' })
    expect(spec(join(root, '.generated/app.tsx'), join(root, 'parts/box/index.tsx'))).toBe(
      '../parts/box/index.tsx'
    )
    expect(spec(join(root, 'app.tsx'), join(root, 'parts/box.tsx'))).toBe('./parts/box.tsx')
    // A `/src/` path whose directory has no package.json falls back to a relative specifier.
    expect(spec(join(root, 'app.tsx'), join(root, 'src/a.ts'))).toBe('./src/a.ts')
  })

  it('maps package src files to exact, root and wildcard export subpaths', () => {
    /** Package with exact, root and wildcard exports. */
    const pkg = writeTree('part-spec-pkg-', {
      'package.json': JSON.stringify({
        name: '@acme/kit',
        exports: {
          '.': { types: './dist/index.d.ts', default: './dist/index.js' },
          './emit': './dist/emit/index.js',
          './types': { types: './dist/types.d.ts' },
          './parts/*': { default: './dist/parts/*/index.js' }
        }
      })
    })
    /** Generated file outside the package. */
    const from = '/app/.generated/app.tsx'
    expect(spec(from, join(pkg, 'src/index.ts'))).toBe('@acme/kit')
    expect(spec(from, join(pkg, 'src/emit/index.ts'))).toBe('@acme/kit/emit')
    expect(spec(from, join(pkg, 'src/parts/text/index.tsx'))).toBe('@acme/kit/parts/text')
    // An unexported source file stays a relative path.
    expect(spec(join(pkg, 'gen/a.ts'), join(pkg, 'src/private.ts'))).toBe('../src/private.ts')
  })

  it('ignores package manifests without a name, without exports, or with invalid JSON', () => {
    /** Manifest lacking a name. */
    const noName = writeTree('part-spec-noname-', {
      'package.json': JSON.stringify({ exports: { '.': './dist/index.js' } })
    })
    /** Manifest with `exports: null`. */
    const nullExports = writeTree('part-spec-null-', {
      'package.json': JSON.stringify({ name: 'x', exports: null })
    })
    /** Unparseable manifest. */
    const broken = writeTree('part-spec-broken-', { 'package.json': '{ not json' })
    for (const dir of [noName, nullExports, broken]) {
      expect(spec(join(dir, 'app.ts'), join(dir, 'src/index.ts'))).toBe('./src/index.ts')
      // The cached negative result yields the same answer on a second lookup.
      expect(spec(join(dir, 'app.ts'), join(dir, 'src/index.ts'))).toBe('./src/index.ts')
    }
  })
})

describe('emit kit project lookups', () => {
  it('resolves units and parts or throws coded errors', async () => {
    /** Scanned fixture project. */
    const project = await kitProject()
    expect(requireUnit(project, 'store', 'app-store').id).toBe('app-store')
    expect(requireUnit(project, 'resource', 'plain-api').kind).toBe('resource')
    expect(requirePart(project, 'badge').id).toBe('badge')

    /** Unknown store. */
    const missingStore = thrown(() => requireUnit(project, 'store', 'nope'))
    expect(missingStore.code).toBe(HostErrorCode.UNIT_NOT_FOUND)
    expect(missingStore.message).toBe('unknown store "nope"')
    /** Ambiguous library store. */
    const ambiguousStore = thrown(() => requireUnit(project, 'store', 'shared'))
    expect(ambiguousStore.code).toBe(HostErrorCode.AMBIGUOUS_UNIT_ID)
    expect(ambiguousStore.message).toContain('ambiguous store "shared"')
    expect(thrown(() => requireUnit(project, 'resource', 'nope')).code).toBe(
      HostErrorCode.UNIT_NOT_FOUND
    )
    expect(thrown(() => requireUnit(project, 'hook', 'nope')).code).toBe(
      HostErrorCode.UNIT_NOT_FOUND
    )
    expect(thrown(() => requirePart(project, 'nope')).code).toBe(HostErrorCode.UNIT_NOT_FOUND)
    /** Ambiguous library part. */
    const ambiguousPart = thrown(() => requirePart(project, 'shared-badge'))
    expect(ambiguousPart.code).toBe(HostErrorCode.AMBIGUOUS_UNIT_ID)
    expect(ambiguousPart.message).toContain('ambiguous part "shared-badge"')

    expect(canonicalStoreId(project, 'app-store')).toBe('app-store')
    expect(canonicalStoreId(project, 'nope')).toBe('nope')
    expect(fileHeader(project)).toContain('from project acme/kit')
  })

  it('reads store scopes, external sources and scoped effect stores', async () => {
    /** Scanned fixture project. */
    const project = await kitProject()
    expect(storeScopeOf(project, 'app-store')).toBe('app')
    expect(storeScopeOf(project, 'page-store')).toBe('page')
    expect(storeScopeOf(project, 'section-store')).toBe('section')
    // External source stores and unknown stores are treated as app singletons.
    expect(storeScopeOf(project, 'ext-store')).toBe('app')
    expect(storeScopeOf(project, 'nope')).toBe('app')
    expect(isExternalSourceStore(project, 'ext-store')).toBe(true)
    expect(isExternalSourceStore(project, 'app-store')).toBe(false)
    expect(isExternalSourceStore(project, 'nope')).toBe(false)
    expect(scopedStoresOfEffect(project, 'sync')).toEqual(['page-store', 'section-store'])
    expect(scopedStoresOfEffect(project, 'nope')).toEqual([])
  })

  it('records page-scoped stores used directly and through derives', async () => {
    /** Scanned fixture project. */
    const project = await kitProject()
    /** Minimal page emission context; only `project` and `pageStores` are read. */
    const ctx = { project, pageStores: new Set<string>() } as unknown as IPageEmitCtx
    notePageStore(ctx, 'app-store')
    expect([...ctx.pageStores]).toEqual([])
    noteDerivePageStores(ctx, 'flag')
    noteDerivePageStores(ctx, 'nope')
    expect([...ctx.pageStores]).toEqual(['page-store'])
  })

  it('finds registered store, resource and context emitters only when configured', async () => {
    /** Scanned fixture project. */
    const scanned = await kitProject()
    /** Registry with one `custom` emitter of each kind. */
    const registry = createPluginRegistry()
    /** Marker emitter objects; only identity is asserted. */
    const emitters = {
      store: { name: 'custom' },
      resource: { name: 'custom' },
      ctx: { name: 'custom' }
    }
    registerPlugin(registry, {
      name: 'emitters',
      storeEmitters: { custom: emitters.store },
      resourceEmitters: { custom: emitters.resource },
      contextEmitters: { custom: emitters.ctx }
    } as unknown as IPartPlugin)
    /** Project view using the populated registry. */
    const project = { ...scanned, pluginRegistry: registry } as IProject
    expect(storeEmitterOf(project, 'emit-store')).toBe(emitters.store)
    expect(storeEmitterOf(project, 'app-store')).toBeUndefined()
    expect(storeEmitterOf(project, 'nope')).toBeUndefined()
    expect(resourceEmitterOf(project, 'emit-api')).toBe(emitters.resource)
    expect(resourceEmitterOf(project, 'plain-api')).toBeUndefined()
    expect(resourceEmitterOf(project, 'nope')).toBeUndefined()
    expect(contextEmitterOf(project, 'emit-ctx')).toBe(emitters.ctx)
    expect(contextEmitterOf(project, 'plain-ctx')).toBeUndefined()
    expect(contextEmitterOf(project, 'nope')).toBeUndefined()
  })
})
