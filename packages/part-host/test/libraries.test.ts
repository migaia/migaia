import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import {
  HostErrorCode,
  buildGraph,
  checkProject,
  generate,
  queryStore,
  scanProject
} from '../src/index.ts'

/** Repo root used to dynamically load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Creates a project consuming one tenant library and one workspace library under `.part/libs/`. */
function createLibrariesFixture(): string {
  /** Temporary consuming project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-libs-'))
  temps.push(root)
  /** Tenant library directory under `.part/libs/tenant-lib`. */
  const tenantDir = join(root, '.part', 'libs', 'tenant-lib')
  /** Workspace library directory under `.part/libs/ws-lib`. */
  const wsDir = join(root, '.part', 'libs', 'ws-lib')

  mkdirSync(join(tenantDir, 'parts', 'price-tag'), { recursive: true })
  mkdirSync(join(tenantDir, 'parts', 'shared-badge'), { recursive: true })
  mkdirSync(join(tenantDir, 'stores'), { recursive: true })
  mkdirSync(join(wsDir, 'parts', 'status-pill'), { recursive: true })
  mkdirSync(join(wsDir, 'parts', 'shared-badge'), { recursive: true })
  mkdirSync(join(wsDir, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  // Tenant library units
  writeFileSync(
    join(tenantDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'tenant-lib', library: 'tenant' })
  )
  writeFileSync(
    join(tenantDir, 'parts', 'price-tag', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'PriceTag', props: { amount: 'number' }, events: [] })\nexport function PriceTag(props: { readonly amount?: number }) { return <span>{props.amount}</span> }\n`
  )
  writeFileSync(
    join(tenantDir, 'parts', 'shared-badge', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'SharedBadge', props: { text: 'string' }, events: [] })\nexport function SharedBadge() { return null }\n`
  )
  writeFileSync(
    join(tenantDir, 'stores', 'tenant-prefs.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { currency: 'USD' }\n`
  )

  // Workspace library units
  writeFileSync(
    join(wsDir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'ws-lib', library: 'workspace', workspace: 'ops' })
  )
  writeFileSync(
    join(wsDir, 'parts', 'status-pill', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'StatusPill', props: { label: 'string' }, events: [] })\nexport function StatusPill(props: { readonly label?: string }) { return <span>{props.label}</span> }\n`
  )
  writeFileSync(
    join(wsDir, 'parts', 'shared-badge', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'SharedBadge', props: { text: 'string' }, events: [] })\nexport function SharedBadge() { return null }\n`
  )
  writeFileSync(
    join(wsDir, 'stores', 'ws-filters.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { status: 'open' }\n`
  )

  // Consuming project
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'app' }))
  writeFileSync(
    join(root, 'part.libs.lock.json'),
    JSON.stringify({
      version: 1,
      libraries: {
        'tenant-lib': { path: './.part/libs/tenant-lib', version: '1.2.0', integrity: 'sha256-t1' },
        'ws-lib': { path: './.part/libs/ws-lib', version: '2.0.1', integrity: 'sha256-w2' }
      }
    })
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box(props: any) { return <div>{props.children}</div> }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'root',
        part: 'box',
        children: [
          {
            id: 'price',
            part: 'price-tag',
            props: { amount: 99 }
          },
          {
            id: 'pill',
            part: 'status-pill',
            bind: { label: { store: 'ws-filters', select: 'status' } }
          },
          {
            id: 'currency-pill',
            part: 'status-pill',
            bind: { label: { store: 'tenant-lib:tenant-prefs', select: 'currency' } }
          }
        ]
      }
    })
  )
  return root
}

/**
 * Strips import paths and identifiers that differ only by `<lib>:` prefix for code-shape
 * comparison.
 */
function normalizeComponentBody(tsx: string): string {
  return tsx
    .split('\n')
    .filter(
      (line) =>
        !line.startsWith('import ') &&
        !line.startsWith('// GENERATED') &&
        !line.startsWith('/** node')
    )
    .join('\n')
    .replaceAll('tenant_lib_', '')
    .replaceAll('ws_lib_', '')
}

describe('tenant and workspace material libraries', () => {
  it('generates identical component code for library units as local copies and records source library + revision in graph store queries', async () => {
    /** Consuming project referencing tenant and workspace libraries. */
    const libRoot = createLibrariesFixture()
    const libProject = await scanProject(libRoot)
    const libGraph = buildGraph(libProject)
    expect(libGraph.problems).toEqual([])
    expect(checkProject(libProject).filter((f) => f.level === 'error')).toEqual([])

    /** Graph query for the tenant library store reports source library and locked version. */
    const tenantStoreInfo = queryStore(libGraph, 'tenant-lib:tenant-prefs')
    expect(tenantStoreInfo.node).toMatchObject({
      origin: 'library',
      source: 'tenant-lib',
      version: '1.2.0'
    })
    const wsStoreInfo = queryStore(libGraph, 'ws-lib:ws-filters')
    expect(wsStoreInfo.node).toMatchObject({
      origin: 'library',
      source: 'ws-lib',
      version: '2.0.1'
    })

    const reactTarget = await loadReactTarget()
    const libOut = join(libRoot, '.generated')
    generate(libProject, libGraph, { outDir: libOut, dev: false }, reactTarget)
    const libPage = readFileSync(join(libOut, 'pages', 'home.tsx'), 'utf8')

    // Local equivalent project with the same parts and stores copied locally.
    const localRoot = mkdtempSync(join(tmpdir(), 'tianshu-local-equiv-'))
    temps.push(localRoot)
    mkdirSync(join(localRoot, 'parts', 'box'), { recursive: true })
    mkdirSync(join(localRoot, 'parts', 'price-tag'), { recursive: true })
    mkdirSync(join(localRoot, 'parts', 'status-pill'), { recursive: true })
    mkdirSync(join(localRoot, 'stores'), { recursive: true })
    mkdirSync(join(localRoot, 'pages'), { recursive: true })
    writeFileSync(
      join(localRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'app' })
    )
    writeFileSync(
      join(localRoot, 'parts', 'box', 'index.tsx'),
      readFileSync(join(libRoot, 'parts', 'box', 'index.tsx'), 'utf8')
    )
    writeFileSync(
      join(localRoot, 'parts', 'price-tag', 'index.tsx'),
      readFileSync(join(libRoot, '.part/libs/tenant-lib/parts/price-tag/index.tsx'), 'utf8')
    )
    writeFileSync(
      join(localRoot, 'parts', 'status-pill', 'index.tsx'),
      readFileSync(join(libRoot, '.part/libs/ws-lib/parts/status-pill/index.tsx'), 'utf8')
    )
    writeFileSync(
      join(localRoot, 'stores', 'tenant-prefs.ts'),
      readFileSync(join(libRoot, '.part/libs/tenant-lib/stores/tenant-prefs.ts'), 'utf8')
    )
    writeFileSync(
      join(localRoot, 'stores', 'ws-filters.ts'),
      readFileSync(join(libRoot, '.part/libs/ws-lib/stores/ws-filters.ts'), 'utf8')
    )
    writeFileSync(
      join(localRoot, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'root',
          part: 'box',
          children: [
            { id: 'price', part: 'price-tag', props: { amount: 99 } },
            {
              id: 'pill',
              part: 'status-pill',
              bind: { label: { store: 'ws-filters', select: 'status' } }
            },
            {
              id: 'currency-pill',
              part: 'status-pill',
              bind: { label: { store: 'tenant-prefs', select: 'currency' } }
            }
          ]
        }
      })
    )
    const localProject = await scanProject(localRoot)
    const localGraph = buildGraph(localProject)
    const localOut = join(localRoot, '.generated')
    generate(localProject, localGraph, { outDir: localOut, dev: false }, reactTarget)
    const localPage = readFileSync(join(localOut, 'pages', 'home.tsx'), 'utf8')

    expect(normalizeComponentBody(libPage)).toBe(normalizeComponentBody(localPage))
  })

  it('rejects ambiguous unqualified library unit references and passes once qualified as <source>:<id>', async () => {
    const root = createLibrariesFixture()
    // Unqualified `shared-badge` exists in both tenant-lib and ws-lib -> ambiguous.
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'b1', part: 'shared-badge', props: { text: 'ambig' } }
      })
    )
    const ambigProj = await scanProject(root)
    const ambigGraph = buildGraph(ambigProj)
    const ambigChecks = checkProject(ambigProj).filter((f) => f.level === 'error')
    expect(ambigGraph.problems.some((p) => p.includes('ambiguous part "shared-badge"'))).toBe(true)
    expect(ambigChecks.some((f) => f.message.includes('ambiguous part "shared-badge"'))).toBe(true)

    // Qualifying with `<source>:<id>` resolves cleanly.
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'b1', part: 'tenant-lib:shared-badge', props: { text: 'ok' } }
      })
    )
    const qualifiedProj = await scanProject(root)
    expect(buildGraph(qualifiedProj).problems).toEqual([])
    expect(checkProject(qualifiedProj).filter((f) => f.level === 'error')).toEqual([])
  })

  it('throws LIBRARY_NOT_FOUND when `.part/libs/` is missing on disk', async () => {
    const root = createLibrariesFixture()
    rmSync(join(root, '.part', 'libs'), { recursive: true, force: true })
    await expect(scanProject(root)).rejects.toMatchObject({
      code: HostErrorCode.LIBRARY_NOT_FOUND
    })
  })
})
