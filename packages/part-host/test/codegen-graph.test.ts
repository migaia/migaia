import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  HostErrorCode,
  buildGraph,
  checkProject,
  createStore,
  executeEditCommand,
  generate,
  queryImpact,
  queryOverview,
  queryStore,
  rewriteConfig,
  scanProject
} from '../src/index.ts'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { partCodegen } from '../src/vite/index.ts'

/** Temporary directories created during tests, cleaned up after each case. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a minimal valid Tianshu metadata project on disk for testing scanner/graph/codegen. */
function createSampleProject(): string {
  /** Temporary project root directory. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-host-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'errors'), { recursive: true })
  mkdirSync(join(root, 'parts', 'button'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo', title: 'Demo' }, null, 2)
  )
  writeFileSync(
    join(root, 'stores', 'counter.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { count: 0 }\n`
  )
  writeFileSync(
    join(root, 'errors', 'demo.ts'),
    `import { defineErrors } from '@migaia/part-host'\nexport default defineErrors({ source: 'acme.demo', codes: { LIMIT: { message: 'errors.limit', severity: 'warning', report: true } } })\n`
  )
  writeFileSync(
    join(root, 'effects', 'inc.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: ['counter'], writes: ['counter'], raises: ['LIMIT'] })\nexport function run(ctx: any) { ctx.stores.counter.setField('count', ctx.stores.counter.get().count + 1) }\n`
  )
  writeFileSync(
    join(root, 'parts', 'button', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Button', props: { label: 'string' }, events: ['press'], container: true })\nexport function Button(props: any) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'root-btn',
          part: 'button',
          bind: { label: { store: 'counter', select: 'count' } },
          on: { press: { steps: [{ effect: 'inc' }] } }
        }
      },
      null,
      2
    )
  )
  return root
}

describe('@migaia/part-host codegen core', () => {
  it('scans project units statically, builds O(V+E) graph queries, and runs contract checks cleanly', async () => {
    /** Temporary sample project directory. */
    const root = createSampleProject()
    /** Scanned project metadata. */
    const project = await scanProject(root)
    expect(project.info.org).toBe('acme')
    expect(project.pages).toHaveLength(1)
    expect(project.storeShapes.get('counter')).toEqual(['count'])

    /** Relationship graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(queryOverview(graph).surfaces.pages).toEqual(['home'])
    expect(queryStore(graph, 'counter')).toBeDefined()
    expect(queryImpact(graph, 'store:counter')?.directCount).toBeGreaterThan(0)

    /** Contract check findings (expect zero errors). */
    const findings = checkProject(project)
    expect(findings.filter((f) => f.level === 'error')).toEqual([])
  })

  it('generates incrementally via injected IGenerateTarget and skips unchanged files', async () => {
    /** Temporary sample project directory. */
    const root = createSampleProject()
    /** Output directory for generated artifacts. */
    const outDir = join(root, '.generated')
    /** Scanned project. */
    const project = await scanProject(root)
    /** Relationship graph. */
    const graph = buildGraph(project)
    /** Minimal test target emitting one deterministic file. */
    const target: IGenerateTarget = {
      name: 'stub',
      emit: (_proj, _graph, opts) =>
        new Map([[join(opts.outDir, 'app.ts'), `export const dev = ${opts.dev}\n`]])
    }

    /** First generation writes the file. */
    const first = generate(project, graph, { outDir, dev: true }, target)
    expect(first).toHaveLength(1)
    expect(readFileSync(first[0], 'utf8')).toContain('dev = true')

    /** Second identical generation writes nothing. */
    const second = generate(project, graph, { outDir, dev: true }, target)
    expect(second).toEqual([])
  })

  it('supports config rewrite, store creation, and deterministic edit commands', () => {
    /** Temporary sample project directory. */
    const root = createSampleProject()
    /** Newly created store file path. */
    const storeFile = join(root, 'stores', 'filters.ts')
    createStore(storeFile, { scope: 'page' })
    expect(readFileSync(storeFile, 'utf8')).toContain("from '@migaia/part-host'")

    rewriteConfig(storeFile, { initial: 'initial', scope: 'app' })
    expect(readFileSync(storeFile, 'utf8')).toContain("scope: 'app'")

    /** Edit command adding a child node to `home.json`. */
    const result = executeEditCommand(root, 'add-node', {
      page: 'home',
      parentId: 'root-btn',
      node: { id: 'child-1', part: 'button', props: { label: 'Child' } }
    })
    expect(result.ok).toBe(true)
    /** Re-read updated page JSON. */
    const updated = JSON.parse(readFileSync(join(root, 'pages', 'home.json'), 'utf8'))
    expect(updated.root.children).toHaveLength(1)
    expect(updated.root.children[0].id).toBe('child-1')

    expect(HostErrorCode.FORM_SCOPE_MISSING).toBe('FORM_SCOPE_MISSING')
  })

  it('isolates production build output from dev output in partCodegen Vite plugin', async () => {
    /** Workspace temp root hosting `projects/acme/demo`. */
    const ws = mkdtempSync(join(tmpdir(), 'tianshu-vite-'))
    tempDirs.push(ws)
    /** Projects root folder. */
    const projectsRoot = join(ws, 'projects')
    /** Demo project folder under `<org>/<name>`. */
    const projRoot = join(projectsRoot, 'acme', 'demo')
    mkdirSync(join(projRoot, 'pages'), { recursive: true })
    mkdirSync(join(projRoot, 'parts', 'box'), { recursive: true })
    writeFileSync(
      join(projRoot, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'demo' })
    )
    writeFileSync(
      join(projRoot, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [] })\nexport function Box() { return null }\n`
    )
    writeFileSync(
      join(projRoot, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', route: '/', root: { id: 'b1', part: 'box' } })
    )

    /** Dev output directory. */
    const outDir = join(ws, '.generated')
    /** Target writing a marker indicating dev vs prod mode. */
    const target: IGenerateTarget = {
      name: 'stub',
      emit: (_p, _g, opts) =>
        new Map([
          [join(opts.outDir, 'entry.ts'), `export const mode = '${opts.dev ? 'dev' : 'prod'}'\n`]
        ])
    }

    /** Generated entry file for `acme/demo`. */
    const devEntry = join(outDir, 'acme', 'demo', 'entry.ts')
    /** Vite plugin instance in serve mode. */
    const [devPlugin] = partCodegen({ projectsRoot, outDir, target })
    devPlugin.config?.({}, { command: 'serve' })
    await devPlugin.configResolved?.({ command: 'serve' })
    expect(readFileSync(devEntry, 'utf8')).toContain("mode = 'dev'")

    /** Vite plugin instance in build mode writes to `<outDir>-build` and keeps dev untouched. */
    const [buildPlugin] = partCodegen({ projectsRoot, outDir, target })
    buildPlugin.config?.({}, { command: 'build' })
    await buildPlugin.configResolved?.({ command: 'build' })
    expect(readFileSync(devEntry, 'utf8')).toContain("mode = 'dev'")
    expect(buildPlugin.load?.(devEntry)).toContain("mode = 'prod'")
  })
})
