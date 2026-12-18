import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildAppClientBundle,
  buildGraph,
  checkProject,
  queryImpact,
  queryNode,
  queryOverview,
  scanProject,
  type IProjectConfig
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { afterEach, describe, expect, it } from 'vitest'

/** Canonical root of `apps/part-editor`. */
const EDITOR_APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/** Canonical root of `apps/part-editor/src`. */
const EDITOR_SRC_ROOT = resolve(EDITOR_APP_ROOT, 'src')

/** Canonical root of `apps/part-editor/metadata`. */
const STUDIO_METADATA_ROOT = resolve(EDITOR_APP_ROOT, 'metadata')

/** Canonical path to the workspace `partom` CLI entry script. */
const PARTOM_CLI = resolve(EDITOR_APP_ROOT, '../../packages/partom-cli/src/cli.ts')

/** Temporary output directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Emits Studio metadata with an optional in-memory router engine override. */
async function emitStudioWithRouter(router: IProjectConfig['router']) {
  const scanned = await scanProject(STUDIO_METADATA_ROOT)
  const project = { ...scanned, config: { ...scanned.config, router } }
  const graph = buildGraph(project)
  const findings = checkProject(project)
  const files = reactTarget.emit(project, graph, {
    outDir: resolve(EDITOR_SRC_ROOT, 'generated'),
    dev: false
  })
  return { project, graph, findings, files }
}

/** Iteratively lists all non-generated `.tsx` files under `rootDir` in O(N). */
function collectNonGeneratedTsx(rootDir: string): readonly string[] {
  /** Stack of directories to visit. */
  const stack: string[] = [rootDir]
  /** Relative `.tsx` paths found. */
  const found: string[] = []
  while (stack.length > 0) {
    /** Directory currently visited. */
    const dir = stack.pop()!
    for (const entry of readdirSync(dir)) {
      /** Full entry path. */
      const full = join(dir, entry)
      /** Filesystem stat for entry. */
      const st = statSync(full)
      if (st.isDirectory()) {
        if (entry === 'generated') continue
        stack.push(full)
      } else if (entry.endsWith('.tsx')) {
        found.push(relative(rootDir, full).replace(/\\/g, '/'))
      }
    }
  }
  return found
}

describe('apps/part-editor self-hosted Tianshu Studio metadata (100% metadata-driven)', () => {
  it('contains ZERO hand-written UI page TSX in apps/part-editor/src/', () => {
    /** Non-generated `.tsx` files in `apps/part-editor/src/`. */
    const tsxFiles = collectNonGeneratedTsx(EDITOR_SRC_ROOT)
    expect(tsxFiles).toEqual(['client/main.tsx'])

    /** Thin bootstrap source of `src/client/main.tsx`. */
    const mainSource = readFileSync(join(EDITOR_SRC_ROOT, 'client', 'main.tsx'), 'utf8')
    expect(mainSource).toContain("from '../generated/app.tsx'")
    expect(mainSource).toContain('createRoot(')
    expect(mainSource).toMatch(/<App\b/)
    expect(mainSource).not.toContain('document.createElement(')
    expect(mainSource).not.toMatch(/<(div|main|section|form|button|input|table|h1|h2|p)\b/)
  })

  it('switches Studio router between react-router and tanstack with zero page JSON edits and bundles cleanly via shared partom pipeline', async () => {
    /** Studio emitted under react-router. */
    const rr = await emitStudioWithRouter('react-router')
    expect(rr.project.info.studio).toBe(true)
    expect(rr.graph.problems).toEqual([])
    expect(rr.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Overview of Studio units and pages. */
    const overview = queryOverview(rr.graph)
    expect([...overview.surfaces.pages].sort()).toEqual(['editor'])

    /** Point query on Studio canvas node. */
    const canvasNode = queryNode(rr.graph, 'fragment:canvas-frame-stage', 'canvas-stage')
    expect(canvasNode?.part?.key).toBe('part:studio:canvas')

    /** Impact query on the primary studio draft store. */
    const impact = queryImpact(rr.graph, 'store:draft')
    expect(impact).toBeDefined()

    /** Studio emitted under TanStack Router with zero page JSON edits. */
    const ts = await emitStudioWithRouter('tanstack')
    expect(ts.graph.problems).toEqual([])
    expect(ts.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Emitted app sources for both router engines. */
    const rrApp = [...rr.files.entries()].find(([k]) => k.endsWith('/app.tsx'))?.[1] ?? ''
    const tsApp = [...ts.files.entries()].find(([k]) => k.endsWith('/app.tsx'))?.[1] ?? ''
    expect(rrApp).toContain('@migaia/part-plugin-router-react-router')
    expect(tsApp).toContain('@migaia/part-plugin-router-tanstack')

    /** Verify `partom generate` emits cleanly into a fresh output directory. */
    const tmpOut = mkdtempSync(join(tmpdir(), 'part-editor-partom-out-'))
    tempDirs.push(tmpOut)
    const cliRaw = execFileSync(
      'bun',
      [PARTOM_CLI, 'generate', '--project', STUDIO_METADATA_ROOT, '--out', tmpOut, '--prod'],
      { encoding: 'utf8' }
    )
    const cliResult = JSON.parse(cliRaw) as {
      readonly ok: boolean
      readonly written: readonly string[]
    }
    expect(cliResult.ok).toBe(true)
    expect(cliResult.written.length).toBeGreaterThanOrEqual(4)

    /** Browser bundle of `src/client/main.tsx` via canonical `@migaia/part-host` Vite pipeline. */
    const built = await buildAppClientBundle({
      appDir: EDITOR_APP_ROOT,
      entry: join(EDITOR_SRC_ROOT, 'client', 'main.tsx'),
      dev: false
    })
    /** Bundled browser JavaScript source text. */
    const bundleText = new TextDecoder().decode(built.js)
    expect(bundleText.length).toBeGreaterThan(0)
    expect(bundleText).not.toContain('oxc-parser')
  }, 30_000)
})
