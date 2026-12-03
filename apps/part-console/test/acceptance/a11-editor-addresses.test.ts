/**
 * Acceptance A11 — the editor is metadata down to its controls, and every editor element has an
 * address (Addendum 42):
 *
 * - The editor generated in dev mode marks every node of its pages and fragments with its
 *   `data-address`, rows of a list template included, and every template row with
 *   `data-item-index`.
 * - Every node of the editor and console graphs (pages and project fragments) is located at the line
 *   that opens the node in its file (its `"id"` is on that line or the next), so an agent opens the
 *   exact place.
 *
 * Reviewer-owned; do not edit.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REPO_ROOT } from './harness.ts'

/** The partom CLI entry run from source. */
const CLI = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')

/** Metadata folders of the two platform apps. */
const APPS = {
  editor: join(REPO_ROOT, 'apps/part-editor/metadata'),
  console: join(REPO_ROOT, 'apps/part-console/metadata')
} as const

/** Dev output folders, one per app, removed after the file. */
const OUT: Record<keyof typeof APPS, string> = { editor: '', console: '' }

/** One metadata node: its id, whether it sits inside a list template, and its file. */
type IMetaNode = { readonly id: string; readonly inTemplate: boolean }

/** Graph entry as `graph.json` stores it. */
type IGraphEntry = {
  readonly key: string
  readonly kind: string
  readonly id: string
  readonly origin?: string
  readonly loc?: { readonly file?: string; readonly line?: number }
}

/** Generates `metadata` in dev mode into a fresh folder; returns it. */
function generateDev(metadata: string): string {
  /** Fresh output folder. */
  const out = mkdtempSync(join(tmpdir(), 'tianshu-a11-'))
  /** Generator run. */
  const run = spawnSync(process.execPath, [CLI, 'generate', '--project', metadata, '--out', out], {
    encoding: 'utf8'
  })
  expect(run.status, `${run.stdout}${run.stderr}`).toBe(0)
  return out
}

/** Every node of `tree` with an id, marking those inside a list template. */
function metaNodes(tree: unknown, inTemplate: boolean, out: IMetaNode[] = []): IMetaNode[] {
  if (tree === null || typeof tree !== 'object') return out
  if (Array.isArray(tree)) {
    for (const item of tree) metaNodes(item, inTemplate, out)
    return out
  }
  /** Node-shaped view of the value. */
  const node = tree as {
    readonly id?: unknown
    readonly part?: unknown
    readonly fragment?: unknown
    readonly template?: unknown
    readonly children?: unknown
    readonly slots?: unknown
  }
  /** True for a node (it names a part or a fragment). */
  const isNode =
    typeof node.id === 'string' && (typeof node.part === 'string' || node.fragment !== undefined)
  if (isNode) out.push({ id: node.id as string, inTemplate })
  /** Children of a template node are its rows. */
  const childInTemplate = inTemplate || (isNode && node.template !== undefined)
  metaNodes(node.children, childInTemplate, out)
  if (node.slots !== undefined && typeof node.slots === 'object')
    metaNodes(Object.values(node.slots as object), childInTemplate, out)
  return out
}

/** JSON files directly inside `dir`, or none when it does not exist. */
function jsonFiles(dir: string): readonly string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((entry) => entry.endsWith('.json') && !entry.endsWith('.schema.json'))
    .map((entry) => join(dir, entry))
}

/** Generated TSX files of a dev output folder (pages and fragments). */
function generatedSources(out: string): string {
  return ['pages', 'fragments']
    .flatMap((dir) =>
      existsSync(join(out, dir))
        ? readdirSync(join(out, dir))
            .filter((entry) => entry.endsWith('.tsx'))
            .map((entry) => readFileSync(join(out, dir, entry), 'utf8'))
        : []
    )
    .join('\n')
}

/** Node ids a dev output marks with `data-address`, as attribute or in an attrs object. */
function addressedIds(source: string): ReadonlySet<string> {
  /** Ids found. */
  const ids = new Set<string>()
  for (const match of source.matchAll(
    /["']?data-address["']?\s*[=:]\s*["']node:[^/"']+\/([^"']+)["']/g
  ))
    if (match[1] !== undefined) ids.add(match[1])
  return ids
}

beforeAll(() => {
  OUT.editor = generateDev(APPS.editor)
  OUT.console = generateDev(APPS.console)
}, 180_000)

afterAll(() => {
  for (const dir of Object.values(OUT))
    if (dir !== '') rmSync(dir, { recursive: true, force: true })
})

describe('A11 editor addresses', () => {
  it('marks every editor node with its address in dev output, list rows included', () => {
    /** Nodes of the editor's pages and fragments. */
    const nodes = [
      ...jsonFiles(join(APPS.editor, 'pages')),
      ...jsonFiles(join(APPS.editor, 'fragments'))
    ].flatMap((file) => metaNodes(JSON.parse(readFileSync(file, 'utf8')).root, false))
    expect(nodes.length).toBeGreaterThan(0)
    /** Dev sources of the editor. */
    const source = generatedSources(OUT.editor)
    /** Ids the dev output marks. */
    const marked = addressedIds(source)
    expect(nodes.filter((node) => !marked.has(node.id)).map((node) => node.id)).toEqual([])
    /** Template rows of the editor. */
    const rows = nodes.filter((node) => node.inTemplate)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      /** Generated block of the row's node. */
      const at = source.search(new RegExp(`node:[^/"']+/${row.id}["']`))
      expect(at, row.id).toBeGreaterThanOrEqual(0)
      expect(source.slice(at, at + 600), `${row.id} row index`).toContain('data-item-index')
    }
  })

  it.each(['editor', 'console'] as const)(
    'locates every %s page and fragment node at the line that opens it',
    (app) => {
      /** Graph of the app. */
      const graph = JSON.parse(readFileSync(join(OUT[app], 'graph.json'), 'utf8')) as {
        readonly nodes: readonly IGraphEntry[]
      }
      /** Misplaced nodes as `<address> -> <file>:<line>`. */
      const misplaced: string[] = []
      /** Lines of each file read so far. */
      const lines = new Map<string, readonly string[]>()
      for (const entry of graph.nodes) {
        if (entry.kind !== 'node' || entry.loc?.file === undefined) continue
        /** Node id after the last `/` of the graph id. */
        const nodeId = entry.id.slice(entry.id.lastIndexOf('/') + 1)
        /** File as the graph names it, inside the app metadata or the repository. */
        const file = [join(APPS[app], entry.loc.file), join(REPO_ROOT, entry.loc.file)].find(
          existsSync
        )
        if (file === undefined || !file.endsWith('.json')) continue
        if (!lines.has(file)) lines.set(file, readFileSync(file, 'utf8').split('\n'))
        /** 0-based index of the located line; the node opens there and its id is on it or the next. */
        const at = (entry.loc.line ?? 0) - 1
        /** The located line and the next one. */
        const text = (lines.get(file) ?? []).slice(at, at + 2).join('\n')
        if (at < 0 || !text.includes(`"${nodeId}"`))
          misplaced.push(`${entry.key} -> ${entry.loc.file}:${entry.loc.line}`)
      }
      expect(misplaced).toEqual([])
    }
  )
})
