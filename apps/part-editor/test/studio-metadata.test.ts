import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { queryImpact, queryNode, queryOverview } from '@migaia/part-host'
import { describe, expect, it } from 'vitest'
import {
  emitStudioMetadata,
  generateStudioMetadata,
  STUDIO_METADATA_ROOT
} from '../src/codegen-studio.ts'

/** Canonical root of `apps/part-editor/src`. */
const EDITOR_SRC_ROOT = resolve(fileURLToPath(new URL('../src', import.meta.url)))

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

  it('switches Studio router between react-router and tanstack with zero page JSON edits and bundles cleanly', async () => {
    /** Studio emitted under react-router. */
    const rr = await emitStudioMetadata({
      metadataRoot: STUDIO_METADATA_ROOT,
      router: 'react-router',
      dev: false
    })
    expect(rr.project.info.studio).toBe(true)
    expect(rr.graph.problems).toEqual([])
    expect(rr.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Overview of Studio units and pages. */
    const overview = queryOverview(rr.graph)
    expect([...overview.surfaces.pages].sort()).toEqual(['editor', 'presets'])

    /** Point query on Studio canvas node. */
    const canvasNode = queryNode(rr.graph, 'editor', 'canvas-stage')
    expect(canvasNode?.part?.key).toBe('part:studio:canvas')

    /** Impact query on the primary studio draft store. */
    const impact = queryImpact(rr.graph, 'store:draft')
    expect(impact).toBeDefined()

    /** Studio emitted under TanStack Router with zero page JSON edits. */
    const ts = await emitStudioMetadata({
      metadataRoot: STUDIO_METADATA_ROOT,
      router: 'tanstack',
      dev: false
    })
    expect(ts.graph.problems).toEqual([])
    expect(ts.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Emitted app sources for both router engines. */
    const rrApp = [...rr.files.entries()].find(([k]) => k.endsWith('/app.tsx'))?.[1] ?? ''
    const tsApp = [...ts.files.entries()].find(([k]) => k.endsWith('/app.tsx'))?.[1] ?? ''
    expect(rrApp).toContain('@migaia/part-plugin-router-react-router')
    expect(tsApp).toContain('@migaia/part-plugin-router-tanstack')

    /** Write generated Studio app to `apps/part-editor/src/generated/`. */
    const generated = await generateStudioMetadata({ dev: false })
    expect(generated.written.length).toBeGreaterThanOrEqual(4)
    execFileSync('oxfmt', [join(EDITOR_SRC_ROOT, 'generated')], { stdio: 'pipe' })

    /** Browser bundle of `src/client/main.tsx` mounting the generated Studio `App`. */
    const built = await Bun.build({
      entrypoints: [join(EDITOR_SRC_ROOT, 'client', 'main.tsx')],
      target: 'browser',
      format: 'esm',
      define: { 'process.env.NODE_ENV': '"production"' }
    })
    expect(built.success).toBe(true)
    /** Bundled browser JavaScript source text. */
    const bundleText = await built.outputs[0]!.text()
    expect(bundleText.length).toBeGreaterThan(0)
    expect(bundleText).not.toContain('oxc-parser')
  })
})
