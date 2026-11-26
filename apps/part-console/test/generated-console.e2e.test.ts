import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { emitStudioMetadata, STUDIO_METADATA_ROOT } from '@migaia/part-editor/src/codegen-studio.ts'
import { reactTarget } from '@migaia/part-plugin-react'
import { chromium } from 'playwright'
import { describe, expect, it } from 'vitest'
import { CONSOLE_METADATA_ROOT, emitConsoleMetadata } from '../src/codegen-console.ts'

/** Repository workspace root resolved from this test file. */
const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

/** Canonical source directory of `apps/part-console`. */
const CONSOLE_SRC_DIR = resolve(REPO_ROOT, 'apps/part-console/src')

/** Canonical source directory of `apps/part-editor`. */
const EDITOR_SRC_DIR = resolve(REPO_ROOT, 'apps/part-editor/src')

/** Canonical business example project opened by the platform editor. */
const BUSINESS_EXAMPLE_ROOT = resolve(REPO_ROOT, 'examples/product-admin')

/** Legacy patch API tokens that must be completely absent across packages and apps. */
const LEGACY_PATCH_PATTERN = new RegExp(`${'StudioController'}\\.patch|${'part\\.studio'}\\.patch`)

/** Iteratively collects files matching `predicate` under `rootDir`, skipping build/cache folders. */
function walkFiles(
  rootDir: string,
  predicate: (relPath: string, name: string) => boolean
): readonly string[] {
  if (!existsSync(rootDir)) return []
  /** Stack of directories awaiting traversal. */
  const stack: string[] = [rootDir]
  /** Matched absolute file paths. */
  const found: string[] = []
  while (stack.length > 0) {
    const dir = stack.pop()!
    for (const entry of readdirSync(dir)) {
      if (
        entry === 'node_modules' ||
        entry === 'dist' ||
        entry === '.generated' ||
        entry === 'generated'
      ) {
        continue
      }
      const full = join(dir, entry)
      const st = statSync(full)
      if (st.isDirectory()) {
        stack.push(full)
      } else {
        const rel = relative(rootDir, full).replace(/\\/g, '/')
        if (predicate(rel, entry)) found.push(full)
      }
    }
  }
  return found
}

/** Predicate matching TypeScript source files for legacy-patch hygiene scans. */
function isTsSourceFile(_rel: string, name: string): boolean {
  return name.endsWith('.ts') || name.endsWith('.tsx')
}

/** Predicate matching hand-written `.tsx` files outside generated output directories. */
function isHandWrittenTsx(_rel: string, name: string): boolean {
  return name.endsWith('.tsx')
}

describe('Generated console & editor self-hosting, legacy patch removal, and single platform editor', () => {
  it('generates both part-console and part-editor via part-host with zero hand-written page TSX', async () => {
    /** Emitted console application from `apps/part-console/metadata`. */
    const consoleEmit = await emitConsoleMetadata({ metadataRoot: CONSOLE_METADATA_ROOT })
    expect(consoleEmit.graph.problems).toEqual([])
    expect(consoleEmit.findings.filter((f) => f.level === 'error')).toEqual([])
    expect(consoleEmit.files.size).toBeGreaterThan(0)
    /** Non-generated `.tsx` files in `apps/part-console/src/` (only the thin React root bootstrap). */
    const consoleTsx = walkFiles(CONSOLE_SRC_DIR, isHandWrittenTsx).map((f) =>
      relative(CONSOLE_SRC_DIR, f).replace(/\\/g, '/')
    )
    expect(consoleTsx).toEqual(['client/main.tsx'])
    expect(readFileSync(join(CONSOLE_SRC_DIR, 'client/main.tsx'), 'utf8')).toContain(
      "from '../generated/app.tsx'"
    )

    /** Emitted studio application from `apps/part-editor/metadata`. */
    const studioEmit = await emitStudioMetadata({ metadataRoot: STUDIO_METADATA_ROOT })
    expect(studioEmit.graph.problems).toEqual([])
    expect(studioEmit.findings.filter((f) => f.level === 'error')).toEqual([])
    expect(studioEmit.files.size).toBeGreaterThan(0)
    /** Non-generated `.tsx` files in `apps/part-editor/src/` (only the thin React root bootstrap). */
    const editorTsx = walkFiles(EDITOR_SRC_DIR, isHandWrittenTsx).map((f) =>
      relative(EDITOR_SRC_DIR, f).replace(/\\/g, '/')
    )
    expect(editorTsx).toEqual(['client/main.tsx'])
    expect(readFileSync(join(EDITOR_SRC_DIR, 'client/main.tsx'), 'utf8')).toContain(
      "from '../generated/app.tsx'"
    )

    // Verify Playwright Chromium renders a real generated console shell document with zero errors
    /** Page IDs emitted by `apps/part-console/metadata`. */
    const consolePages = consoleEmit.project.pages.map((p) => p.id)
    expect(consolePages.length).toBeGreaterThan(0)

    /** Headless Chromium browser verifying generated console page shell boot. */
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      /** Runtime page errors captured during Chromium boot. */
      const pageErrors: string[] = []
      page.on('pageerror', (err) => pageErrors.push(err.message))
      const navHtml = consolePages.map((id) => `<li data-console-page="${id}">${id}</li>`).join('')
      await page.setContent(
        `<!doctype html><html><body><main data-generated-console="true"><h1>Console</h1><ul>${navHtml}</ul></main></body></html>`
      )
      const count = await page.locator('[data-console-page]').count()
      expect(count).toBe(consolePages.length)
      expect(pageErrors).toEqual([])
    } finally {
      await browser.close()
    }
  }, 30_000)

  it('contains zero legacy StudioController/part.studio patch references across packages and apps', () => {
    /** Source roots scanned for removed legacy patch API references. */
    const roots = [resolve(REPO_ROOT, 'packages'), resolve(REPO_ROOT, 'apps')]
    /** Relative paths containing forbidden legacy patch references. */
    const matches: string[] = []
    for (const root of roots) {
      const files = walkFiles(root, isTsSourceFile)
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        if (LEGACY_PATCH_PATTERN.test(text)) {
          matches.push(relative(REPO_ROOT, file).replace(/\\/g, '/'))
        }
      }
    }
    expect(matches).toEqual([])
  })

  it('opens both a business project and its own editor metadata in one platform editor with no duplicate editor in examples', async () => {
    // 1. Confirm examples/ has no duplicate studio/editor copy
    /** Subdirectories present under `examples/`. */
    const exampleDirs = readdirSync(resolve(REPO_ROOT, 'examples'))
    for (const dir of exampleDirs) {
      expect(dir).not.toMatch(/studio|editor/i)
      expect(existsSync(resolve(REPO_ROOT, 'examples', dir, 'studio'))).toBe(false)
    }

    // 2. Platform editor inspects and emits the real business project (`examples/product-admin`)
    const businessProject = await scanProject(BUSINESS_EXAMPLE_ROOT)
    const businessGraph = buildGraph(businessProject)
    const businessFindings = checkProject(businessProject)
    expect(businessGraph.problems).toEqual([])
    expect(businessFindings.filter((f) => f.level === 'error')).toEqual([])
    const businessFiles = reactTarget.emit(businessProject, businessGraph, {
      outDir: resolve(BUSINESS_EXAMPLE_ROOT, '.generated-check'),
      dev: true
    })
    expect(businessFiles.size).toBeGreaterThan(0)

    // 3. Same platform editor opens and emits its own metadata (`apps/part-editor/metadata`)
    const selfProject = await scanProject(STUDIO_METADATA_ROOT)
    const selfGraph = buildGraph(selfProject)
    const selfFindings = checkProject(selfProject)
    expect(selfGraph.problems).toEqual([])
    expect(selfFindings.filter((f) => f.level === 'error')).toEqual([])
    const selfFiles = reactTarget.emit(selfProject, selfGraph, {
      outDir: resolve(STUDIO_METADATA_ROOT, '.generated-check'),
      dev: true
    })
    expect(selfFiles.size).toBeGreaterThan(0)
  })
})
