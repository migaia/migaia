import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode, buildGraph, generateProjectTypes, scanProject } from '../src/index.ts'

/** Repo root used to locate the workspace TypeScript compiler binary. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a minimal valid metadata project for material and generated-type checks. */
function createMaterialProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-materials-'))
  temps.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'parts', 'badge'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'materials-demo' })
  )
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initialOrders' })\nexport const initialOrders = { items: [] }\n`
  )
  writeFileSync(
    join(root, 'resources', 'orders-api.ts'),
    `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'fetchOrders' }, reads: ['list'] })\nexport async function fetchOrders() { return [] }\n`
  )
  writeFileSync(
    join(root, 'effects', 'refresh-orders.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runRefresh', reads: ['orders'], writes: ['orders'], resources: ['orders-api'] })\nexport async function runRefresh() { return undefined }\n`
  )
  writeFileSync(
    join(root, 'parts', 'badge', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Badge', props: { text: 'string' }, events: [] })\nexport function Badge() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'b1', part: 'badge', props: { text: 'ok' } }
    })
  )
  return root
}

/** Runs tsc `--noEmit` against a temporary tsconfig and returns exit code plus output. */
function runTypecheck(tsconfigPath: string): { readonly ok: boolean; readonly output: string } {
  /** Workspace tsc binary path. */
  const tscBin = join(REPO_ROOT, 'node_modules', '.bin', 'tsc')
  try {
    const out = execFileSync(tscBin, ['-p', tsconfigPath, '--noEmit'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: 'pipe'
    })
    return { ok: true, output: out }
  } catch (error) {
    const err = error as { readonly stdout?: string; readonly stderr?: string }
    return { ok: false, output: `${err.stdout ?? ''}\n${err.stderr ?? ''}` }
  }
}

describe('material references and generated project types', () => {
  it('reports MATERIAL_MISSING with file path and export name when config references an unexported material', async () => {
    /** Copy with an effect referencing a non-existent export name. */
    const root = createMaterialProject()
    writeFileSync(
      join(root, 'effects', 'refresh-orders.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'missingRunner', reads: ['orders'], writes: ['orders'], resources: ['orders-api'] })\nexport async function runRefresh() { return undefined }\n`
    )
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Relationship graph capturing missing material diagnostics. */
    const graph = buildGraph(project)
    expect(graph.problems.length).toBeGreaterThan(0)
    expect(graph.problems[0]).toContain(HostErrorCode.MATERIAL_MISSING)
    expect(graph.problems[0]).toContain('effects/refresh-orders.ts')
    expect(graph.problems[0]).toContain('missingRunner')
  })

  it('rejects misnamed material and context references during TypeScript typecheck using generated project types', async () => {
    /** Valid project whose types are generated into `.generated/project-types.d.ts`. */
    const root = createMaterialProject()
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Generated TypeScript declaration text. */
    const dts = generateProjectTypes(project)
    writeFileSync(join(root, 'project-types.d.ts'), dts)
    writeFileSync(
      join(root, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'ESNext',
          target: 'ES2022',
          skipLibCheck: true
        },
        include: ['project-types.d.ts', 'probe.ts']
      })
    )

    // Valid references pass typecheck.
    writeFileSync(
      join(root, 'probe.ts'),
      [
        `import type { IMaterialExport, IProjectEffectContext } from './project-types.d.ts'`,
        `export const validRun: IMaterialExport<'effect:refresh-orders'> = 'runRefresh'`,
        `export const validStore = (ctx: IProjectEffectContext<'refresh-orders'>) => ctx.stores.orders`,
        ''
      ].join('\n')
    )
    /** Typecheck result for valid material and context keys. */
    const validRes = runTypecheck(join(root, 'tsconfig.json'))
    expect(validRes.ok, validRes.output).toBe(true)

    // Wrong material name and undeclared store fail typecheck.
    writeFileSync(
      join(root, 'probe.ts'),
      [
        `import type { IMaterialExport, IProjectEffectContext } from './project-types.d.ts'`,
        `export const badRun: IMaterialExport<'effect:refresh-orders'> = 'wrongExportName'`,
        `export const badStore = (ctx: IProjectEffectContext<'refresh-orders'>) => ctx.stores.nonExistentStore`,
        ''
      ].join('\n')
    )
    /** Typecheck result for invalid material and store keys. */
    const invalidRes = runTypecheck(join(root, 'tsconfig.json'))
    expect(invalidRes.ok).toBe(false)
    expect(invalidRes.output).toContain('wrongExportName')
    expect(invalidRes.output).toContain('nonExistentStore')
  })
})
