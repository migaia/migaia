import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  generate,
  HostErrorCode,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry,
  type IProject
} from '@migaia/part-host'
import { ResourceRead, Store } from '@migaia/part-runtime'
import { emitWiring, reactTarget } from '../src/index.ts'
import { createBootStoreHandle, mirrorResourceRead } from '../src/runtime/index.ts'
import shellPlugin from '../src/shell/plugin.ts'

/** Monorepo root directory resolved from this test file for TypeScript module resolution. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** Computes a relative POSIX module path from `configDir` to `repoRel` inside the workspace. */
function toRelativeTsPath(configDir: string, repoRel: string): string {
  /** POSIX-normalized relative path from `configDir`. */
  const rel = relative(configDir, join(REPO_ROOT, repoRel)).replaceAll('\\', '/')
  return rel.startsWith('.') ? rel : `./${rel}`
}

/** Type-checks a generated `boot.ts` file using the workspace `bun check` TypeScript compiler. */
function typecheckGeneratedFile(entryFile: string): {
  readonly ok: boolean
  readonly output: string
} {
  /** Directory hosting the temporary isolated tsconfig. */
  const configDir = dirname(entryFile)
  /** Temporary tsconfig written next to `entryFile` for isolated typecheck verification. */
  const tsconfigPath = join(configDir, 'tsconfig.boot-check.json')
  writeFileSync(
    tsconfigPath,
    JSON.stringify({
      compilerOptions: {
        noEmit: true,
        strict: true,
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        skipLibCheck: true,
        jsx: 'react-jsx',
        paths: {
          '@migaia/part-host': [toRelativeTsPath(configDir, 'packages/part-host/src/index.ts')],
          '@migaia/part-runtime': [
            toRelativeTsPath(configDir, 'packages/part-runtime/src/index.ts')
          ],
          '@migaia/part-runtime/shell': [
            toRelativeTsPath(configDir, 'packages/part-runtime/src/shell/index.ts')
          ],
          '@migaia/part-plugin-react/runtime': [
            toRelativeTsPath(configDir, 'packages/part-plugin-react/src/runtime/index.ts')
          ]
        }
      },
      files: [entryFile]
    })
  )
  /** Result of invoking the workspace TypeScript checker on `entryFile`. */
  const run = spawnSync('bun', ['check', '-p', tsconfigPath], {
    cwd: REPO_ROOT,
    encoding: 'utf8'
  })
  return {
    ok: run.status === 0,
    output: `${run.stdout ?? ''}${run.stderr ?? ''}`
  }
}

/** Temporary directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a generic metadata project declaring `part.config.ts` `boot` mirrors and hooks. */
function createBootProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-boot-emit-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'helpers'), { recursive: true })
  mkdirSync(join(root, 'messages'), { recursive: true })
  mkdirSync(join(root, 'parts', 'view'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'boot-demo' })
  )
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'
export default defineProjectConfig({
  plugins: ['query-tanstack'],
  boot: {
    mirrors: [
      { resource: 'api.items', store: 'cache', field: 'items', statusField: 'itemsStatus', skipOnErrorResult: true }
    ],
    hooks: [
      {
        helper: 'client-boot',
        run: 'startClientBoot',
        i18n: true,
        stores: ['cache'],
        readers: ['api'],
        exports: {
          extraFetch: { unit: 'resource:api', export: 'fetchExtra' }
        },
        options: { pollPath: '/__poll' }
      }
    ]
  }
})
`
  )
  writeFileSync(
    join(root, 'stores', 'cache.ts'),
    `import { defineStore } from '@migaia/part-host'
export const initial = { items: [] as unknown[], itemsStatus: 'idle' }
export default defineStore({ initial: 'initial' })
`
  )
  writeFileSync(
    join(root, 'resources', 'api.ts'),
    `import { defineResource } from '@migaia/part-host'
export async function fetchItems() { return ['a'] }
export async function fetchExtra() { return { ok: true } }
export default defineResource({ operations: { items: 'fetchItems' }, reads: ['items'] })
`
  )
  writeFileSync(
    join(root, 'helpers', 'client-boot.ts'),
    `import { defineHelper } from '@migaia/part-host'
export function startClientBoot(_ctx: unknown): void {}
export default defineHelper({})
`
  )
  writeFileSync(
    join(root, 'messages', 'common.ts'),
    `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { title: 'Demo' }, zh: { title: '示例' } } as const
export default defineMessages({ catalogs: 'catalogs', defaultLocale: 'en' })
`
  )
  writeFileSync(
    join(root, 'parts', 'view', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export function View() { return null }
export default definePart({ component: 'View', props: {}, events: [] })
`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'v', part: 'view' } })
  )
  return root
}

describe('declarative boot emitter (reactTarget)', () => {
  it('emits boot.ts from part.config.ts mirrors and startup hooks with zero app-specific names', async () => {
    /** Sample project root. */
    const root = createBootProject()
    /** Output directory for generated modules. */
    const outDir = join(root, '.generated')
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Capability graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    generate(project, graph, { outDir, dev: false }, reactTarget)
    expect(existsSync(join(outDir, 'boot.ts'))).toBe(true)

    /** Generated boot module source. */
    const boot = readFileSync(join(outDir, 'boot.ts'), 'utf8')
    expect(boot).toContain('export function bootApp(): void')
    expect(boot).toContain("from '@migaia/part-plugin-react/runtime'")
    expect(boot).toContain('mirrorResourceRead(store_cache, read_api_items,')
    expect(boot).not.toContain('as never')
    expect(boot).toContain('statusField: "itemsStatus"')
    expect(boot).toContain('skipOnErrorResult: true')
    expect(boot).toContain('startClientBoot')
    expect(boot).toContain('fetchExtra')
    expect(boot).toContain('"pollPath":"/__poll"')
    expect(boot).toContain('i18n')
    expect(boot).toContain('read_api_items')
  })

  it('types generated boot.ts hook contexts strictly so mismatched helper signatures fail typecheck', async () => {
    /** Sample project root. */
    const root = createBootProject()
    /** Output directory for generated modules. */
    const outDir = join(root, '.generated')
    /** Strongly typed helper matching the declared stores, readers, exports, i18n, and options. */
    writeFileSync(
      join(root, 'helpers', 'client-boot.ts'),
      `import { defineHelper } from '@migaia/part-host'
export function startClientBoot(_ctx: {
  readonly i18n: { readonly setLocale: (next: string) => void }
  readonly stores: {
    readonly cache: {
      readonly get: () => { readonly items: unknown[]; readonly itemsStatus: string }
      readonly setField: (field: string, value: unknown) => void
      readonly subscribe: (fn: () => void) => () => void
    }
  }
  readonly readers: { readonly api: { readonly items: { readonly refetch: () => Promise<unknown> } } }
  readonly exports: { readonly extraFetch: () => Promise<{ readonly ok: boolean }> }
  readonly options: { readonly pollPath: string }
}): void {}
export default defineHelper({})
`
    )
    const okProject = await scanProject(root, 'typed-ok')
    const okGraph = buildGraph(okProject)
    generate(okProject, okGraph, { outDir, dev: false }, reactTarget)
    const okCheck = typecheckGeneratedFile(join(outDir, 'boot.ts'))
    expect(okCheck.ok, okCheck.output).toBe(true)

    /** Mismatched helper signature expecting a non-existent numeric field on `stores.cache`. */
    writeFileSync(
      join(root, 'helpers', 'client-boot.ts'),
      `import { defineHelper } from '@migaia/part-host'
export function startClientBoot(_ctx: {
  readonly stores: {
    readonly cache: {
      readonly get: () => { readonly missingNumericCount: number }
    }
  }
}): void {}
export default defineHelper({})
`
    )
    const badProject = await scanProject(root, 'typed-bad')
    const badGraph = buildGraph(badProject)
    generate(badProject, badGraph, { outDir, dev: false }, reactTarget)
    /**
     * Typecheck must fail when `boot.ts` passes concrete `Store<IState_cache>` to a mismatched
     * helper signature.
     */
    const badCheck = typecheckGeneratedFile(join(outDir, 'boot.ts'))
    expect(badCheck.ok).toBe(false)
    expect(badCheck.output).toContain('missingNumericCount')
  })

  it('adapts non-builtin resource engines cleanly in boot.ts without missing read_* imports', async () => {
    /** Sample project root. */
    const root = createBootProject()
    /** Scanned project with resource switched to tanstack in memory. */
    const scanned = await scanProject(root)
    /** Updated units map overriding resource:api to emit: tanstack. */
    const units = new Map(scanned.units)
    const apiUnit = units.get('resource:api')!
    if (apiUnit.config.kind === 'resource') {
      units.set('resource:api', { ...apiUnit, config: { ...apiUnit.config, emit: 'tanstack' } })
    }
    const project: IProject = { ...scanned, units }
    const graph = buildGraph(project)
    const files = reactTarget.emit(project, graph, { outDir: join(root, '.gen-tq'), dev: false })
    const boot = files.get(join(root, '.gen-tq', 'boot.ts')) ?? ''
    expect(boot).toContain('resource_api')
    expect(boot).toContain('new ResourceRead("api.items"')
    expect(boot).not.toContain('read_api_items')
  })

  it('throws coded part.host errors when boot config references missing units or exports', async () => {
    /** Sample project root. */
    const root = createBootProject()
    /** Scanned baseline project. */
    const scanned = await scanProject(root)
    const badProject: IProject = {
      ...scanned,
      config: {
        ...scanned.config,
        boot: {
          hooks: [{ helper: 'missing-helper', run: 'boot' }]
        }
      }
    }
    const graph = buildGraph(badProject)
    let caught: unknown
    try {
      reactTarget.emit(badProject, graph, { outDir: join(root, '.gen-bad'), dev: false })
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string })?.code).toBe(HostErrorCode.UNIT_NOT_FOUND)
    expect((caught as Error).message).toContain('boot.hooks[0]')
  })

  it('emits Vite HMR locale preservation in dev wiring.ts only and wires localized boundary text', async () => {
    /** Sample project root. */
    const root = createBootProject()
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'v',
          part: 'view',
          boundary: {
            fallbackTitle: { $t: 'common:title' },
            fallbackText: { $t: 'common:title' },
            resetLabel: { $t: 'common:title' }
          }
        }
      })
    )
    const project = await scanProject(root, 'hmr-boundary')
    registerPlugin(project.pluginRegistry as IMutablePluginRegistry, shellPlugin)
    const graph = buildGraph(project)

    /** Dev wiring preserves active i18n locale across HMR via `import.meta.hot.data`. */
    const devWiring = emitWiring(project, join(root, '.gen-dev', 'wiring.ts'), true)
    expect(devWiring).toContain('__partomI18nLocale')
    expect(devWiring).toContain('.dispose(')

    /** Production wiring omits HMR locale boilerplate. */
    const prodWiring = emitWiring(project, join(root, '.gen-prod', 'wiring.ts'), false)
    expect(prodWiring).not.toContain('__partomI18nLocale')

    /** Boundary layer emits `t(...)` and `useT(i18n)` for `{ $t }` boundary fallback props. */
    const files = reactTarget.emit(project, graph, { outDir: join(root, '.gen-prod'), dev: false })
    const homePage = files.get(join(root, '.gen-prod', 'pages', 'home.tsx')) ?? ''
    expect(homePage).toContain('useT(i18n)')
    expect(homePage).toContain('fallbackTitle={t("common:title")}')
    expect(homePage).toContain('fallbackText={t("common:title")}')
    expect(homePage).toContain('resetLabel={t("common:title")}')
  })

  it('mirrors resource snapshots into a store and adapts handles with createBootStoreHandle', async () => {
    /** Store receiving mirrored snapshots. */
    const store = new Store<{ items: unknown; status: string }>({ items: ['seed'], status: 'idle' })
    /** Counter driving alternating error and data payloads. */
    let step = 0
    /** Resource read under test. */
    const reader = new ResourceRead('api.items', async () => {
      step += 1
      if (step === 1) return { ok: false, error: 'denied' }
      return ['first', 'second']
    })
    /** Adapted handle verifying `createBootStoreHandle` preserves `setField` and `subscribe`. */
    const adapted = createBootStoreHandle(store, store.subscribe)
    /** Unsubscribe handle returned by mirrorResourceRead. */
    const stop = mirrorResourceRead(adapted, reader, {
      field: 'items',
      statusField: 'status',
      skipOnErrorResult: true
    })
    try {
      await reader.refetch()
      expect(store.get().items).toEqual(['seed'])
      expect(store.get().status).toBe('ready')

      await reader.refetch()
      expect(store.get().items).toEqual(['first', 'second'])
      expect(store.get().status).toBe('ready')
    } finally {
      stop()
    }
  })
})
