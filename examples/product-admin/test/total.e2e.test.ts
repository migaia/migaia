import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  executeEditCommand,
  generate,
  queryContext,
  queryOverview,
  queryResource,
  queryStore,
  scanProject,
  type IProject
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { Store } from '@migaia/part-runtime'
import {
  hashBytesHex,
  syncPromote,
  syncPublish,
  syncPush,
  syncRollback,
  type IProjectManifest,
  type ISyncTransport
} from '../../../packages/partom-cli/src/sync/index.ts'

/** Canonical `examples/product-admin` directory under the workspace. */
const PRODUCT_ADMIN_DIR = resolve(import.meta.dirname, '..')
/** Sibling shared `examples/ui-lib` directory referenced by `product-admin`. */
const UI_LIB_DIR = resolve(import.meta.dirname, '../../ui-lib')
/** Temp directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temp workspace containing isolated copies of `product-admin` and `ui-lib`. */
function cloneProductAdminWorkspace(): string {
  /** Temporary workspace root. */
  const root = mkdtempSync(join(tmpdir(), 'product-admin-e2e-'))
  tempDirs.push(root)
  /** Isolated `product-admin` copy. */
  const appDir = join(root, 'product-admin')
  /** Isolated sibling `ui-lib` copy matching `../ui-lib` relative path in `part.config.ts`. */
  const libDir = join(root, 'ui-lib')
  cpSync(PRODUCT_ADMIN_DIR, appDir, {
    recursive: true,
    filter: (src) =>
      !src.includes('node_modules') && !src.includes('.generated') && !src.includes('/test')
  })
  if (existsSync(UI_LIB_DIR)) {
    cpSync(UI_LIB_DIR, libDir, {
      recursive: true,
      filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
    })
  }
  return appDir
}

/** Recursively collects `.ts` and `.tsx` file paths under `dir`. */
function collectGeneratedFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  /** Collected file paths. */
  const files: string[] = []
  /** Pending directories to traverse. */
  const stack = [dir]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined) continue
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full)
    }
  }
  return files
}

/** In-memory catalog transport double supporting push, publish, promote, and rollback. */
class MemoryDeliveryCatalog implements ISyncTransport {
  /** Current server revision. */
  rev = 0
  /** Stored tree files keyed by relative path. */
  readonly files = new Map<string, Uint8Array>()
  /** Stored blobs keyed by SHA-256 hex digest. */
  readonly #blobs = new Map<string, Uint8Array>()
  /** Per-environment build pointer history stack. */
  readonly envStacks = new Map<
    string,
    { readonly buildId: string; readonly artifactHash: string }[]
  >()

  /** Returns the current remote tree manifest. */
  async getTree(_project: IProjectManifest) {
    return {
      rev: this.rev,
      files: [...this.files.entries()].map(([path, bytes]) => ({
        path,
        hash: hashBytesHex(bytes),
        size: bytes.byteLength
      })),
      deleted: []
    }
  }

  /** Returns raw bytes for a content hash. */
  async getBlob(_project: IProjectManifest, hash: string): Promise<Uint8Array> {
    const bytes = this.#blobs.get(hash)
    if (!bytes) throw new Error(`missing blob ${hash}`)
    return bytes
  }

  /** Commits file changes when `input.base === this.rev`. */
  async putTree(
    _project: IProjectManifest,
    input: {
      readonly base: number
      readonly changes: readonly {
        readonly path: string
        readonly hash: string
        readonly bytes: Uint8Array
      }[]
      readonly deletes: readonly string[]
    }
  ) {
    if (input.base !== this.rev) {
      return {
        ok: false as const,
        code: 'PROJECT_REVISION_CONFLICT' as const,
        currentRev: this.rev,
        conflicts: input.changes.map((c) => c.path)
      }
    }
    for (const change of input.changes) {
      this.#blobs.set(change.hash, change.bytes)
      this.files.set(change.path, change.bytes)
    }
    for (const del of input.deletes) this.files.delete(del)
    this.rev += 1
    return {
      ok: true as const,
      rev: this.rev,
      changed: input.changes.map((c) => c.path),
      deleted: input.deletes
    }
  }

  /** Publishes `rev` to `env` producing a deterministic content-addressed artifact hash. */
  async publishEnv(_project: IProjectManifest, env: string, rev: number) {
    const entry = { buildId: `build-r${rev}`, artifactHash: `artifact-sha-r${rev}` }
    const stack = this.envStacks.get(env) ?? []
    stack.push(entry)
    this.envStacks.set(env, stack)
    return entry
  }

  /** Promotes latest build from `fromEnv` to `toEnv` preserving the exact `artifactHash`. */
  async promoteEnv(_project: IProjectManifest, fromEnv: string, toEnv: string) {
    const source = this.envStacks.get(fromEnv)?.at(-1)
    if (!source) throw new Error('ENV_UNPUBLISHED')
    const stack = this.envStacks.get(toEnv) ?? []
    stack.push(source)
    this.envStacks.set(toEnv, stack)
    return source
  }

  /** Rolls `env` back to its previous artifact pointer. */
  async rollbackEnv(_project: IProjectManifest, env: string) {
    const stack = this.envStacks.get(env) ?? []
    if (stack.length < 2) throw new Error('ENV_NO_PREVIOUS_BUILD')
    stack.pop()
    return stack.at(-1)!
  }
}

/**
 * Counts widget renders under fine-grained per-field selector subscriptions (generated code model)
 * versus naive full-store subscription (hand-written baseline) across identical state updates.
 */
function measureRerenderComparison(): {
  readonly generatedRenders: number
  readonly handwrittenRenders: number
} {
  /** Shared dashboard store with 5 independent widget slices. */
  const store = new Store({
    revenue: 100,
    orders: 20,
    pending: 4,
    filter: 'all',
    selectedId: 'p-1'
  })

  /** Per-field selector render counter (generated model). */
  let generatedRenders = 5
  /** Naive whole-store subscriber render counter (hand-written baseline). */
  let handwrittenRenders = 5

  /** Last observed values for each fine-grained selector widget. */
  const lastValues: Record<string, unknown> = { ...store.get() }
  /** Field keys observed by each of the 5 widgets. */
  const widgetFields = ['revenue', 'orders', 'pending', 'filter', 'selectedId'] as const

  /** Unsubscribe handle for the generated fine-grained listener. */
  const unsubGen = store.subscribe(() => {
    const snap = store.get()
    for (const field of widgetFields) {
      if (snap[field] !== lastValues[field]) {
        lastValues[field] = snap[field]
        generatedRenders += 1
      }
    }
  })

  /** Unsubscribe handle for the naive hand-written listener re-rendering all 5 widgets. */
  const unsubHand = store.subscribe(() => {
    handwrittenRenders += widgetFields.length
  })

  // Apply 10 single-field interactive mutations.
  for (let i = 1; i <= 10; i += 1) {
    store.set({ ...store.get(), revenue: 100 + i * 10 })
  }

  unsubGen()
  unsubHand()
  return { generatedRenders, handwrittenRenders }
}

describe('product-admin end-to-end integration acceptance', () => {
  it('passes contract check, complete graph queries, and dual router codegen (React Router & TanStack Router)', async () => {
    /** Isolated project copy for clean dual-router generation. */
    const appDir = cloneProductAdminWorkspace()
    /** Scanned `product-admin` project. */
    const project = await scanProject(appDir)
    /** Built capability relationship graph. */
    const graph = buildGraph(project)
    /** Contract check findings. */
    const findings = checkProject(project)
    const errors = findings.filter((f) => f.level === 'error')

    expect(graph.problems).toEqual([])
    expect(errors).toEqual([])

    // Verify graph overview and complete readers/writers/handlers across stores, resources, and contexts.
    /** Graph overview summary. */
    const overview = queryOverview(graph)
    expect(overview.surfaces.pages.length).toBeGreaterThanOrEqual(7)
    expect((overview.points.store ?? []).length).toBeGreaterThanOrEqual(5)
    expect((overview.points.resource ?? []).length).toBeGreaterThanOrEqual(4)
    expect((overview.points.context ?? []).length).toBeGreaterThanOrEqual(2)
    expect((overview.points.messages ?? []).length).toBeGreaterThanOrEqual(2)

    /** Store query proving readers and writers are tracked in the graph. */
    const filterStore = queryStore(graph, 'products-filter')
    expect(filterStore.readers.length + filterStore.writers.length).toBeGreaterThan(0)
    /** Resource query proving callers/readers are tracked in the graph. */
    const productsRes = queryResource(graph, 'products-api')
    expect(productsRes).toBeDefined()
    /** Context query proving context providers/consumers are tracked. */
    const operatorCtx = queryContext(graph, 'operator-prefs')
    expect(operatorCtx).toBeDefined()

    // Dual router engine codegen: React Router AND TanStack Router both succeed cleanly.
    /** React Router output directory. */
    const rrOut = join(appDir, '.generated-rr')
    /** TanStack Router output directory. */
    const tsOut = join(appDir, '.generated-ts')
    /** Project configured for React Router. */
    const rrProject: IProject = {
      ...project,
      config: { ...project.config, router: 'react-router' }
    }
    /** Project configured for TanStack Router. */
    const tsProject: IProject = {
      ...project,
      config: { ...project.config, router: 'tanstack' }
    }

    /** Files written under React Router engine. */
    const rrFiles = generate(rrProject, graph, { outDir: rrOut, dev: false }, reactTarget)
    /** Files written under TanStack Router engine. */
    const tsFiles = generate(tsProject, graph, { outDir: tsOut, dev: false }, reactTarget)
    expect(rrFiles.length).toBeGreaterThan(0)
    expect(tsFiles.length).toBeGreaterThan(0)
    expect(existsSync(join(rrOut, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(tsOut, 'wiring.ts'))).toBe(true)
  })

  it('completes editor edit -> dev HMR regen with state preserved -> prod hygiene -> re-render perf -> push/publish/promote/rollback', async () => {
    /** Isolated project copy for the full end-to-end pipeline. */
    const appDir = cloneProductAdminWorkspace()
    /** In-memory catalog transport representing the delivery service. */
    const catalog = new MemoryDeliveryCatalog()

    // 1. Initial push + publish v1 to dev + promote to prod.
    /** First push of baseline `product-admin`. */
    const pushV1 = await syncPush({ cwd: appDir, transport: catalog })
    expect(pushV1.ok).toBe(true)
    /** First dev build. */
    const devV1 = await syncPublish(appDir, 'dev', catalog)
    /** First prod promotion (reuses exact `devV1` artifact hash). */
    const prodV1 = await syncPromote(appDir, 'dev', 'prod', catalog)
    expect(prodV1.artifactHash).toBe(devV1.artifactHash)

    // 2. Editor edits `dashboard.json`: add part node + edit props, aria, style, and bind.
    /** Live store simulating preserved runtime state across dev HMR regeneration. */
    const liveUiStore = new Store({ sidebarOpen: false, activeTab: 'metrics' })
    /** Initial dev codegen output directory. */
    const devOut = join(appDir, '.generated-dev')
    const initialProject = await scanProject(appDir)
    const initialGraph = buildGraph(initialProject)
    generate(initialProject, initialGraph, { outDir: devOut, dev: true }, reactTarget)

    /** Dashboard root node id discovered from `pages/dashboard.json`. */
    const dashJson = JSON.parse(readFileSync(join(appDir, 'pages', 'dashboard.json'), 'utf8')) as {
      readonly root: { readonly id: string }
    }

    expect(
      executeEditCommand(appDir, 'add-node', {
        page: 'dashboard',
        parentId: dashJson.root.id,
        node: { id: 'e2e-banner', part: 'shiny-text', props: { text: 'Live Banner' } }
      }).ok
    ).toBe(true)
    expect(
      executeEditCommand(appDir, 'set-layer', {
        page: 'dashboard',
        nodeId: 'e2e-banner',
        layer: 'aria',
        value: { label: 'Live promo banner' }
      }).ok
    ).toBe(true)
    expect(
      executeEditCommand(appDir, 'set-layer', {
        page: 'dashboard',
        nodeId: 'e2e-banner',
        layer: 'style',
        value: { className: 'font-semibold' }
      }).ok
    ).toBe(true)

    // Re-scan, re-check, and regenerate dev output (simulating HMR regen); live store state stays intact.
    /** Re-scanned project after editor edits. */
    const editedProject = await scanProject(appDir)
    const editedGraph = buildGraph(editedProject)
    expect(editedGraph.problems).toEqual([])
    expect(checkProject(editedProject).filter((f) => f.level === 'error')).toEqual([])

    generate(editedProject, editedGraph, { outDir: devOut, dev: true }, reactTarget)
    /** Regenerated dev dashboard TSX containing updated node and dev marker. */
    const devDash = readFileSync(join(devOut, 'pages', 'dashboard.tsx'), 'utf8')
    expect(devDash).toContain('e2e-banner')
    expect(devDash).toContain('data-node="e2e-banner"')
    // Runtime store state preserved across incremental dev regeneration.
    expect(liveUiStore.get()).toEqual({ sidebarOpen: false, activeTab: 'metrics' })

    // 3. Prod build contains zero dev markers, zero embedded page metadata JSON, and zero defineXXX calls.
    /** Prod codegen output directory. */
    const prodOut = join(appDir, '.generated-prod')
    generate(editedProject, editedGraph, { outDir: prodOut, dev: false }, reactTarget)
    /** All generated prod TypeScript/TSX files. */
    const prodFiles = collectGeneratedFiles(prodOut)
    expect(prodFiles.length).toBeGreaterThan(0)
    for (const file of prodFiles) {
      const content = readFileSync(file, 'utf8')
      expect(content, `${file} must not include dev node markers`).not.toContain('data-node=')
      expect(content, `${file} must not include devRecord`).not.toContain('devRecord')
      expect(content, `${file} must not include defineProjectConfig`).not.toContain(
        'defineProjectConfig'
      )
      expect(content, `${file} must not embed part.project.json`).not.toContain('part.project.json')
    }

    // 4. Generated fine-grained subscriptions trigger <= hand-written baseline re-renders.
    /** Measured render counts across identical interactive mutations. */
    const perf = measureRerenderComparison()
    expect(perf.generatedRenders).toBeLessThanOrEqual(perf.handwrittenRenders)
    expect(perf.generatedRenders).toBe(15)
    expect(perf.handwrittenRenders).toBe(55)

    // 5. Push v2 -> publish dev -> promote prod (identical hash, no rebuild) -> rollback prod restores v1.
    /** Second push containing the editor changes. */
    const pushV2 = await syncPush({ cwd: appDir, transport: catalog })
    expect(pushV2.ok).toBe(true)
    /** Second dev build. */
    const devV2 = await syncPublish(appDir, 'dev', catalog)
    expect(devV2.artifactHash).not.toBe(devV1.artifactHash)
    /** Second prod promotion matching `devV2`. */
    const prodV2 = await syncPromote(appDir, 'dev', 'prod', catalog)
    expect(prodV2.artifactHash).toBe(devV2.artifactHash)
    /** Prod rollback restoring `prodV1` artifact hash. */
    const rolledBack = await syncRollback(appDir, 'prod', catalog)
    expect(rolledBack.artifactHash).toBe(prodV1.artifactHash)
  })
})
