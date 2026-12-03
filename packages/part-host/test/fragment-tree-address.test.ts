/**
 * A project fragment's tree is addressed like a page, as `fragment:<id>`:
 *
 * - The graph location of a node inside a fragment is the line that opens that node in the fragment
 *   file, as for a page node, so an agent can open the exact place.
 * - The tree edit commands (`set-prop`, `add-node`, `move-node`, `remove-node`) accept `{ page:
 *   'fragment:<id>' }` and rewrite `fragments/<id>.json`.
 * - A fragment that a library ships belongs to that library: a tree edit on it is refused with a
 *   coded error and leaves its file unchanged.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, executeEditCommand, queryNode, scanProject } from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes UTF-8 `content` at `relPath` under `root`, creating parent directories. */
function writeProjectFile(root: string, relPath: string, content: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, 'utf8')
}

/** Source of a container part `id` rendered by component `name`. */
function partSource(name: string): string {
  return `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: '${name}', props: { label: 'string' }, events: [], container: true })\nexport function ${name}(props: { children?: unknown }) { return props.children ?? null }\n`
}

/** Project fragment `currency-switch`: a row holding a label and a toggle. */
const PROJECT_FRAGMENT = {
  id: 'currency-switch',
  props: { label: 'text' },
  root: {
    id: 'currency-row',
    part: 'box',
    children: [
      { id: 'currency-label', part: 'box', props: { label: 'Currency' } },
      { id: 'currency-toggle', part: 'box', props: { label: 'USD' } }
    ]
  }
}

/** Library fragment `banner` shipped by the `tenant-lib` library. */
const LIBRARY_FRAGMENT = {
  id: 'banner',
  root: { id: 'banner-root', part: 'box', children: [{ id: 'banner-text', part: 'box' }] }
}

/** Seeds a project with one project fragment, one library fragment and a page using both. */
function createProject(): string {
  /** Fresh temporary project root registered for cleanup. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-fragment-tree-'))
  tempDirs.push(root)
  writeProjectFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'app' }))
  writeProjectFile(root, 'parts/box/index.tsx', partSource('Box'))
  writeProjectFile(
    root,
    'fragments/currency-switch.json',
    `${JSON.stringify(PROJECT_FRAGMENT, null, 2)}\n`
  )
  writeProjectFile(
    root,
    '.part/libs/tenant-lib/part.project.json',
    JSON.stringify({ org: 'acme', project: 'tenant-lib', library: 'tenant' })
  )
  writeProjectFile(
    root,
    '.part/libs/tenant-lib/fragments/banner.json',
    `${JSON.stringify(LIBRARY_FRAGMENT, null, 2)}\n`
  )
  writeProjectFile(
    root,
    'part.libs.lock.json',
    JSON.stringify({
      version: 1,
      libraries: {
        'tenant-lib': { path: './.part/libs/tenant-lib', version: '1.0.0', integrity: 'sha256-t' }
      }
    })
  )
  writeProjectFile(
    root,
    'pages/home.json',
    `${JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'home-root',
          part: 'box',
          children: [
            { id: 'switch', part: '', fragment: 'currency-switch', props: {} },
            { id: 'top', part: '', fragment: 'tenant-lib:banner', props: {} }
          ]
        }
      },
      null,
      2
    )}\n`
  )
  return root
}

/** 1-based line of the first line of `file` that contains `"id": "<nodeId>"`. */
function lineOfNode(file: string, nodeId: string): number {
  /** Lines of the fragment file. */
  const lines = readFileSync(file, 'utf8').split('\n')
  return lines.findIndex((line) => line.includes(`"id": "${nodeId}"`)) + 1
}

/** Ids of the children of `nodeId` in the fragment file at `file`, in order. */
function childIds(file: string, nodeId: string): readonly string[] {
  /** Parsed fragment definition. */
  const fragment = JSON.parse(readFileSync(file, 'utf8')) as typeof PROJECT_FRAGMENT
  /** Root and its direct children; the fixture is two levels deep. */
  const nodes = [fragment.root, ...fragment.root.children]
  /** Node whose children are listed. */
  const parent = nodes.find((node) => node.id === nodeId) as
    | { readonly children?: readonly { readonly id: string }[] }
    | undefined
  return (parent?.children ?? []).map((child) => child.id)
}

describe('fragment tree addresses', () => {
  it('locates a fragment node at the line that opens it in the fragment file', async () => {
    const root = createProject()
    /** Absolute path of the project fragment file. */
    const file = join(root, 'fragments/currency-switch.json')
    /** Graph of the project. */
    const graph = buildGraph(await scanProject(root))
    /** Graph entry of the toggle inside the fragment. */
    const node = queryNode(graph, 'fragment:currency-switch', 'currency-toggle') as
      | { readonly node?: { readonly loc?: { readonly line?: number; readonly file?: string } } }
      | undefined
    expect(node?.node?.loc?.file).toBe('fragments/currency-switch.json')
    /** Line holding the toggle's id; the node object opens on it or on the line before. */
    const idLine = lineOfNode(file, 'currency-toggle')
    expect(idLine).toBeGreaterThan(2)
    expect([idLine - 1, idLine]).toContain(node?.node?.loc?.line)
  })

  it('edits a project fragment tree through { page: "fragment:<id>" }', async () => {
    const root = createProject()
    /** Absolute path of the project fragment file. */
    const file = join(root, 'fragments/currency-switch.json')
    /** Address of the fragment tree. */
    const page = 'fragment:currency-switch'

    const setProp = executeEditCommand(root, 'set-prop', {
      page,
      nodeId: 'currency-label',
      name: 'label',
      value: 'Pay in'
    })
    expect(setProp.ok).toBe(true)
    expect(setProp.file).toBe(file)

    const add = executeEditCommand(root, 'add-node', {
      page,
      parentId: 'currency-row',
      node: { id: 'currency-hint', part: 'box' }
    })
    expect(add.affectedIds).toEqual(['currency-hint'])
    expect(childIds(file, 'currency-row')).toEqual([
      'currency-label',
      'currency-toggle',
      'currency-hint'
    ])

    executeEditCommand(root, 'move-node', {
      page,
      nodeId: 'currency-hint',
      parentId: 'currency-row',
      index: 0
    })
    expect(childIds(file, 'currency-row')).toEqual([
      'currency-hint',
      'currency-label',
      'currency-toggle'
    ])

    const remove = executeEditCommand(root, 'remove-node', { page, nodeId: 'currency-hint' })
    expect(remove.affectedIds).toEqual(['currency-hint'])
    expect(childIds(file, 'currency-row')).toEqual(['currency-label', 'currency-toggle'])

    /** Graph after the edits. */
    const graph = buildGraph(await scanProject(root))
    expect(queryNode(graph, page, 'currency-hint')).toBeUndefined()
    expect(queryNode(graph, page, 'currency-label')).toBeDefined()
    expect(
      (JSON.parse(readFileSync(file, 'utf8')) as typeof PROJECT_FRAGMENT).root.children[0]?.props
    ).toEqual({ label: 'Pay in' })
  })

  it('refuses a tree edit on a library fragment and leaves its file unchanged', () => {
    const root = createProject()
    /** Absolute path of the library fragment file. */
    const file = join(root, '.part/libs/tenant-lib/fragments/banner.json')
    /** Library fragment text before the edit. */
    const before = readFileSync(file, 'utf8')
    /** Value thrown by the refused edit. */
    let caught: unknown
    try {
      executeEditCommand(root, 'set-prop', {
        page: 'fragment:tenant-lib:banner',
        nodeId: 'banner-text',
        name: 'label',
        value: 'Hello'
      })
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string } | undefined)?.code).toBe('FRAGMENT_READ_ONLY')
    expect(readFileSync(file, 'utf8')).toBe(before)
  })
})
