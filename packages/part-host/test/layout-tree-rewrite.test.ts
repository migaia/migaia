/**
 * Layout tree write-back edge cases: every tree edit on `layouts/<id>.ts` leaves a file the
 * repository formatter accepts unchanged, keeps untouched text (comments included), and the scanned
 * tree matches the edit. Covers a removed last key (its comma goes), a key added to a broken
 * object, an array that grows past one line, a move between parents, and a prop removal.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  executeEditCommand,
  findInProject,
  openLayoutTreePage,
  resolveAddressOrThrow,
  scanProject,
  writeLayoutTreeRoot
} from '../src/index.ts'
import { LayoutTreeSource } from '../src/tree-rewrite.ts'

/** Monorepo root holding `.oxfmtrc.json` and the workspace `oxfmt` binary. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Workspace `oxfmt` binary. */
const OXFMT_BIN = join(REPO_ROOT, 'node_modules/.bin/oxfmt')

/** Repository formatter configuration. */
const OXFMT_CONFIG = join(REPO_ROOT, '.oxfmtrc.json')

/** Temporary projects removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Formatted layout source the edits start from; the comment must survive every edit. */
const LAYOUT_SOURCE = `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '看板', en: 'Board' },
  slots: { content: { required: true } },
  root: {
    id: 'board',
    part: 'grid-box',
    layout: { display: 'grid', columns: '12', gap: '4' },
    children: [
      {
        id: 'main',
        part: 'card-panel',
        // Main region keeps its comment.
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'side',
        part: 'scale-panel',
        props: { axis: 'x', minWidth: 200 },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 }
      }
    ]
  }
})
`

/** Creates a project holding `layouts/board.ts`, formatted once, and returns its root. */
function createProject(): { readonly root: string; readonly file: string } {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-tree-rewrite-'))
  tempDirs.push(root)
  /** Layout file path. */
  const file = join(root, 'layouts/board.ts')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'ops' }))
  writeFileSync(file, LAYOUT_SOURCE)
  /** Formatter run that normalizes the seed file. */
  const run = spawnSync(OXFMT_BIN, ['-c', OXFMT_CONFIG, '--write', file], { encoding: 'utf8' })
  expect(run.status, run.stderr).toBe(0)
  return { root, file }
}

/** Asserts the formatter would not change `file`. */
function expectFormatted(file: string): void {
  /** Formatter check run. */
  const run = spawnSync(OXFMT_BIN, ['-c', OXFMT_CONFIG, '--check', file], { encoding: 'utf8' })
  expect(run.status, `${run.stdout}${run.stderr}\n${readFileSync(file, 'utf8')}`).toBe(0)
}

/** Runs one tree command on `layout:board`. */
function editBoard(root: string, command: string, payload: Record<string, unknown>): void {
  executeEditCommand(root, command, { page: 'layout:board', ...payload })
}

describe('layout tree write-back', () => {
  it('drops the comma of a removed last key and keeps comments', () => {
    const { root, file } = createProject()
    editBoard(root, 'set-layer', { nodeId: 'side', layer: 'layout', value: null })
    expectFormatted(file)
    /** Written source. */
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('// Main region keeps its comment.')
    expect(LayoutTreeSource.open(file)?.root().children?.[1]).toEqual({
      id: 'side',
      part: 'scale-panel',
      props: { axis: 'x', minWidth: 200 }
    })
  })

  it('adds a key to a broken object and grows an array past one line', () => {
    const { root, file } = createProject()
    editBoard(root, 'set-layer', {
      nodeId: 'side',
      layer: 'aria',
      value: { label: { $t: 'layouts:boardSide' } }
    })
    editBoard(root, 'add-node', {
      parentId: 'main',
      node: {
        id: 'main-note-with-a-long-identifier',
        part: 'native-panel',
        props: { tone: 'muted' }
      }
    })
    editBoard(root, 'add-node', {
      parentId: 'main',
      node: {
        id: 'main-badge-with-a-long-identifier',
        part: 'native-panel',
        props: { tone: 'info' }
      }
    })
    expectFormatted(file)
    /** Scanned tree after the edits. */
    const tree = LayoutTreeSource.open(file)?.root()
    expect(tree?.children?.[1].aria).toEqual({ label: { $t: 'layouts:boardSide' } })
    expect(tree?.children?.[0].children?.map((child) => child.id ?? child.slot)).toEqual([
      'content',
      'main-note-with-a-long-identifier',
      'main-badge-with-a-long-identifier'
    ])
    expect(readFileSync(file, 'utf8')).toContain('// Main region keeps its comment.')
  })

  it('moves a node between parents and removes a prop, staying formatted', () => {
    const { root, file } = createProject()
    editBoard(root, 'add-node', {
      parentId: 'side',
      node: { id: 'side-note', part: 'native-panel' }
    })
    editBoard(root, 'move-node', { nodeId: 'side-note', parentId: 'main', index: 0 })
    editBoard(root, 'set-prop', { nodeId: 'side', name: 'minWidth', delete: true })
    expectFormatted(file)
    /** Scanned tree after the edits. */
    const tree = LayoutTreeSource.open(file)?.root()
    expect(tree?.children?.[0].children?.map((child) => child.id ?? child.slot)).toEqual([
      'side-note',
      'content'
    ])
    expect(tree?.children?.[1].children).toEqual([])
    expect(tree?.children?.[1].props).toEqual({ axis: 'x' })
  })

  it('keeps a value on one line when only a trailing comment passes the width', () => {
    const { root, file } = createProject()
    /** Seed with a long trailing comment after the side props. */
    const seeded = readFileSync(file, 'utf8').replace(
      "props: { axis: 'x', minWidth: 200 },",
      "props: { axis: 'x', minWidth: 200 }, // side settings are read by the scale region at runtime"
    )
    writeFileSync(file, seeded)
    expectFormatted(file)
    editBoard(root, 'set-prop', { nodeId: 'side', name: 'axis', value: 'y' })
    expectFormatted(file)
    expect(readFileSync(file, 'utf8')).toContain("props: { axis: 'y', minWidth: 200 }, // side")
  })

  it('edits a root written with as const', () => {
    const { root, file } = createProject()
    /** Seed whose root is a const assertion. */
    const seeded = readFileSync(file, 'utf8').replace(/\n  \}\n\}\)\n$/, '\n  } as const\n})\n')
    expect(seeded).toContain('} as const')
    writeFileSync(file, seeded)
    expectFormatted(file)
    editBoard(root, 'set-prop', { nodeId: 'side', name: 'axis', value: 'y' })
    expectFormatted(file)
    /** Written source. */
    const text = readFileSync(file, 'utf8')
    expect(text).toContain("props: { axis: 'y', minWidth: 200 }")
    expect(text).toContain('} as const')
  })

  it('locates layout nodes by repository path in a project nested in a workspace', async () => {
    /** Workspace root holding the nested project. */
    const workspace = mkdtempSync(join(tmpdir(), 'part-host-tree-workspace-'))
    tempDirs.push(workspace)
    writeFileSync(join(workspace, 'pnpm-workspace.yaml'), 'packages: []\n')
    /** Nested project root. */
    const root = join(workspace, 'apps/demo')
    mkdirSync(join(root, 'layouts'), { recursive: true })
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'ops' }))
    writeFileSync(join(root, 'layouts/board.ts'), LAYOUT_SOURCE)
    /** Scanned nested project. */
    const project = await scanProject(root)
    /** Graph of the nested project. */
    const graph = buildGraph(project)
    expect(resolveAddressOrThrow(project, graph, 'node:layout:board/side').loc.file).toBe(
      'apps/demo/layouts/board.ts'
    )
    /** Find hit for the side region. */
    const hit = findInProject(project, { query: 'side' }).items.find(
      (item) => item.address === 'node:layout:board/side'
    )
    expect(hit?.loc?.file).toBe('apps/demo/layouts/board.ts')
  })

  it('binds a region label to messages through set-i18n-text on a layout page', () => {
    const { root, file } = createProject()
    executeEditCommand(root, 'set-i18n-text', {
      page: 'layout:board',
      nodeId: 'side',
      target: { kind: 'aria', name: 'label' },
      values: { zh: '侧栏', en: 'Side' }
    })
    expectFormatted(file)
    /** Side region after the edit. */
    const side = LayoutTreeSource.open(file)?.root().children?.[1]
    expect(side?.aria).toEqual({ label: { $t: 'layouts.board.side.aria.label' } })
    /** Message catalog the label was written to. */
    const catalog = readFileSync(join(root, 'messages/common.ts'), 'utf8')
    expect(catalog).toContain('侧栏')
    expect(catalog).toContain('Side')
    expect(readFileSync(file, 'utf8')).not.toContain('侧栏')
  })

  it('rejects set-i18n-text on an unknown layout page with a coded error', () => {
    const { root } = createProject()
    expect(() =>
      executeEditCommand(root, 'set-i18n-text', {
        page: 'layout:missing',
        nodeId: 'side',
        target: { kind: 'aria', name: 'label' },
        values: { zh: '侧栏', en: 'Side' }
      })
    ).toThrow(expect.objectContaining({ code: 'EDIT_TARGET_NOT_FOUND' }))
  })

  it('refuses a layout page id that leaves the layouts folder', () => {
    const { root, file } = createProject()
    mkdirSync(join(root, 'other'), { recursive: true })
    writeFileSync(join(root, 'other', 'board.ts'), readFileSync(file, 'utf8'), 'utf8')
    expect(() => openLayoutTreePage(root, 'layout:../other/board')).toThrow(
      expect.objectContaining({ code: 'EDIT_TARGET_NOT_FOUND' })
    )
  })

  it('replaces a whole layout tree, keeping comments and the formatter output', () => {
    const { root, file } = createProject()
    /** Current tree. */
    const tree = LayoutTreeSource.open(file)?.root()
    if (tree === undefined) throw new Error('layout tree missing')
    /** Tree with the side region turned into a native panel. */
    const next = {
      ...tree,
      children: tree.children?.map((child) =>
        child.id === 'side' ? { ...child, part: 'native-panel' } : child
      )
    }
    expect(writeLayoutTreeRoot(root, 'layout:board', next)).toBe(file)
    expectFormatted(file)
    expect(LayoutTreeSource.open(file)?.root().children?.[1].part).toBe('native-panel')
    expect(readFileSync(file, 'utf8')).toContain('// Main region keeps its comment.')
  })
})
