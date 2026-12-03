/**
 * Layout target validation and undo metadata for `executeEditCommand`:
 *
 * - Tree edit commands (`set-prop`, `set-layer`, `add-node`, `remove-node`, `batch-nodes`) accept `{
 *   layout: '<id>' }` (in addition to `{ page: 'layout:<id>' }`) to mutate `layouts/<id>.ts`.
 * - Rewriting `layouts/<id>.ts` preserves `oxfmt`-clean formatting (`oxfmt --check` exits `0`).
 * - Single-node `set-prop` (with `name`) and `set-layer` return `previousValue` for 1-step undo, and
 *   `batch-nodes` returns `previousValues` keyed by touched node id.
 * - Passing both `page` and `layout`, or passing neither `page` nor `layout`, throws a coded host
 *   error (`code` matching `/^[A-Z][A-Z_]+$/`) without mutating files.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  executeEditCommand,
  queryNode,
  scanProject,
  type IEditCommandResult
} from '../src/index.ts'

/** Monorepo root used to locate `.oxfmtrc.json` and the workspace `oxfmt` binary. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Workspace `oxfmt` CLI binary path. */
const OXFMT_BIN = join(REPO_ROOT, 'node_modules/.bin/oxfmt')

/** Repository `oxfmt` configuration file path. */
const OXFMT_CONFIG = join(REPO_ROOT, '.oxfmtrc.json')

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Grid cell placement in 1-based CSS grid lines. */
type ICell = {
  readonly colStart: number
  readonly colSpan: number
  readonly rowStart: number
  readonly rowSpan: number
}

/** Edit command result extended with undo fields asserted for layout tree edits. */
type IUndoEditResult = IEditCommandResult & {
  readonly previousValue?: unknown
  readonly previousValues?: Readonly<Record<string, unknown>>
}

/** Reference cells for the 3-region ops board layout. */
const BOARD: Readonly<Record<'main' | 'side' | 'log', ICell>> = {
  main: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
  side: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
  log: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 }
}

/** Initial `layouts/ops-board.ts` source before formatting with `oxfmt`. */
const INITIAL_LAYOUT_SOURCE = `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
  slots: { content: { required: true }, side: {}, log: {} },
  root: {
    id: 'ops-grid',
    part: 'grid-box',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'card-panel',
        aria: { label: { $t: 'layouts:opsMain' } },
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'scale-panel',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { $t: 'layouts:opsSide' } },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'side' }]
      },
      {
        id: 'ops-log',
        part: 'native-panel',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 },
        children: [{ slot: 'log' }]
      }
    ]
  }
})
`

/** Writes UTF-8 `content` at project-relative `relPath`, creating parent directories. */
function writeProjectFile(root: string, relPath: string, content: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, 'utf8')
}

/** Formats `filePath` in place with `oxfmt` using the repository `.oxfmtrc.json`. */
function formatWithOxfmt(filePath: string): void {
  /** Subprocess outcome for `oxfmt --write`. */
  const run = spawnSync(OXFMT_BIN, ['-c', OXFMT_CONFIG, '--write', filePath], { encoding: 'utf8' })
  expect(run.status, `oxfmt --write failed:\n${run.stdout}${run.stderr}`).toBe(0)
}

/** Asserts that `filePath` already matches `oxfmt` output without needing any reformatting. */
function expectOxfmtStable(filePath: string): void {
  /** Subprocess outcome for `oxfmt --check`. */
  const run = spawnSync(OXFMT_BIN, ['-c', OXFMT_CONFIG, '--check', filePath], { encoding: 'utf8' })
  expect(
    run.status,
    `expected ${filePath} to stay oxfmt-formatted:\n${run.stdout}${run.stderr}\n${readFileSync(filePath, 'utf8')}`
  ).toBe(0)
}

/**
 * Seeds a temporary project containing local grid parts, `layouts/ops-board.ts`, and
 * `pages/orders.json`.
 */
function createLayoutEditProject(): string {
  /** Fresh temporary project root registered for cleanup. */
  const root = mkdtempSync(join(tmpdir(), 'part-host-layout-target-'))
  tempDirs.push(root)
  writeProjectFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  /** Local fixture part definitions so tree edits do not depend on external plugin packages. */
  const partSpecs: Readonly<Record<string, readonly [string, string]>> = {
    'grid-box': ['GridBox', "{ component: 'GridBox', props: {}, events: [], container: true }"],
    'card-panel': [
      'CardPanel',
      "{ component: 'CardPanel', props: { title: 'string' }, events: [], container: true }"
    ],
    'native-panel': [
      'NativePanel',
      "{ component: 'NativePanel', props: {}, events: [], container: true }"
    ],
    'scale-panel': [
      'ScalePanel',
      "{ component: 'ScalePanel', props: { axis: { type: 'string', options: ['x', 'y'] }, minWidth: 'number' }, events: ['resize'], container: true }"
    ]
  }
  for (const [id, [componentName, specText]] of Object.entries(partSpecs)) {
    writeProjectFile(
      root,
      `parts/${id}/index.tsx`,
      `import { definePart } from '@migaia/part-host'\nexport default definePart(${specText})\nexport function ${componentName}(props: { children?: unknown }) { return props.children ?? null }\n`
    )
  }
  writeProjectFile(
    root,
    'messages/layouts.ts',
    `import { defineMessages } from '@migaia/part-host'\nexport const layoutMessages = {\n  en: { opsMain: 'Main', opsSide: 'Side', opsLog: 'Log' },\n  zh: { opsMain: '主内容', opsSide: '侧栏', opsLog: '日志' }\n} as const\nexport default defineMessages({ defaultLocale: 'en', catalogs: 'layoutMessages' })\n`
  )
  /** Absolute path to `layouts/ops-board.ts` formatted once with `oxfmt` as baseline. */
  const layoutFile = join(root, 'layouts/ops-board.ts')
  writeProjectFile(root, 'layouts/ops-board.ts', INITIAL_LAYOUT_SOURCE)
  formatWithOxfmt(layoutFile)
  writeProjectFile(
    root,
    'pages/orders.json',
    `${JSON.stringify(
      {
        id: 'orders',
        route: '/orders',
        layout: 'ops-board',
        root: {
          id: 'orders-body',
          part: 'card-panel',
          props: { title: 'Orders' },
          children: [{ id: 'orders-note', part: 'native-panel' }]
        }
      },
      null,
      2
    )}\n`
  )
  return root
}

/** Runs `executeEditCommand` expecting a coded error (`code` matching `/^[A-Z][A-Z_]+$/`). */
function expectCodedEditError(
  root: string,
  command: string,
  payload: Readonly<Record<string, unknown>>
): { readonly code: string; readonly message: string } {
  /** Thrown value captured from `executeEditCommand`, if any. */
  let caught: unknown
  try {
    executeEditCommand(root, command, payload)
  } catch (error) {
    caught = error
  }
  expect(caught, `${command} with ${JSON.stringify(payload)} must throw`).toBeDefined()
  /** Narrowed coded error fields inspected by the caller. */
  const coded = caught as { readonly code?: unknown; readonly message?: unknown }
  expect(typeof coded.code).toBe('string')
  expect(String(coded.code)).toMatch(/^[A-Z][A-Z_]+$/)
  return { code: String(coded.code), message: String(coded.message ?? '') }
}

describe('layout target validation and undo metadata in executeEditCommand', () => {
  it('supports { layout: "<id>" } across tree commands while keeping oxfmt-formatted layouts/<id>.ts stable', async () => {
    /** Temporary project root with an `oxfmt`-formatted `layouts/ops-board.ts`. */
    const root = createLayoutEditProject()
    /** Path to the layout module mutated by every command below. */
    const layoutFile = join(root, 'layouts/ops-board.ts')

    /** Outcome of `set-prop` addressed via `{ layout: 'ops-board' }`. */
    const setProp = executeEditCommand(root, 'set-prop', {
      layout: 'ops-board',
      nodeId: 'ops-side',
      name: 'axis',
      value: 'y'
    }) as IUndoEditResult
    expect(setProp.ok).toBe(true)
    expect(setProp.file).toBe(layoutFile)
    expect(setProp.previousValue).toBe('x')
    expectOxfmtStable(layoutFile)

    /** Outcome of `set-layer` addressed via `{ layout: 'ops-board' }`. */
    const setLayer = executeEditCommand(root, 'set-layer', {
      layout: 'ops-board',
      nodeId: 'ops-log',
      layer: 'layout',
      value: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 3 }
    }) as IUndoEditResult
    expect(setLayer.ok).toBe(true)
    expect(setLayer.previousValue).toEqual(BOARD.log)
    expectOxfmtStable(layoutFile)

    /** Outcome of `add-node` inserting a child inside `ops-log` via `{ layout: 'ops-board' }`. */
    const addNode = executeEditCommand(root, 'add-node', {
      layout: 'ops-board',
      parentId: 'ops-log',
      node: { id: 'ops-log-badge', part: 'native-panel' }
    })
    expect(addNode.affectedIds).toEqual(['ops-log-badge'])
    expectOxfmtStable(layoutFile)

    /** Scanned project and graph after `add-node` confirming the added layout node is indexed. */
    const afterAddProject = await scanProject(root)
    /** Relationship graph built after `add-node`. */
    const afterAddGraph = buildGraph(afterAddProject)
    expect(queryNode(afterAddGraph, 'layout:ops-board', 'ops-log-badge')).toBeDefined()

    /** Outcome of `remove-node` deleting `ops-log-badge` via `{ layout: 'ops-board' }`. */
    const removeNode = executeEditCommand(root, 'remove-node', {
      layout: 'ops-board',
      nodeId: 'ops-log-badge'
    })
    expect(removeNode.affectedIds).toEqual(['ops-log-badge'])
    expectOxfmtStable(layoutFile)

    /**
     * Outcome of `batch-nodes` updating multiple region cells atomically via `{ layout: 'ops-board'
     * }`.
     */
    const batch = executeEditCommand(root, 'batch-nodes', {
      layout: 'ops-board',
      action: 'set-layer',
      layer: 'layout',
      values: {
        'ops-main': { colStart: 1, colSpan: 7, rowStart: 1, rowSpan: 4 },
        'ops-side': { colStart: 8, colSpan: 5, rowStart: 1, rowSpan: 4 }
      }
    }) as IUndoEditResult
    expect(batch.ok).toBe(true)
    expect(batch.previousValues).toEqual({
      'ops-main': BOARD.main,
      'ops-side': BOARD.side
    })
    expectOxfmtStable(layoutFile)

    /** Final scanned project after all five layout tree commands. */
    const finalProject = await scanProject(root)
    /** Final relationship graph after all five layout tree commands. */
    const finalGraph = buildGraph(finalProject)
    expect(queryNode(finalGraph, 'layout:ops-board', 'ops-log-badge')).toBeUndefined()
    expect(
      (queryNode(finalGraph, 'layout:ops-board', 'ops-side') as { props?: unknown }).props
    ).toEqual({
      axis: 'y',
      minWidth: 200
    })
    expect(
      (queryNode(finalGraph, 'layout:ops-board', 'ops-side') as { layout?: unknown }).layout
    ).toEqual({
      colStart: 8,
      colSpan: 5,
      rowStart: 1,
      rowSpan: 4
    })
    expect(checkProject(finalProject)).toEqual([])
  })

  it('restores oxfmt-formatted layouts/<id>.ts byte-for-byte when undoing with previousValue and previousValues', () => {
    /** Temporary project root with baseline `oxfmt`-formatted `layouts/ops-board.ts`. */
    const root = createLayoutEditProject()
    /** Path to `layouts/ops-board.ts`. */
    const layoutFile = join(root, 'layouts/ops-board.ts')
    /** Baseline formatted text captured prior to edits. */
    const baseline = readFileSync(layoutFile, 'utf8')

    /** Forward `set-prop` edit changing `axis` from `'x'` to `'y'`. */
    const propEdit = executeEditCommand(root, 'set-prop', {
      layout: 'ops-board',
      nodeId: 'ops-side',
      name: 'axis',
      value: 'y'
    }) as IUndoEditResult
    expect(propEdit.previousValue).toBe('x')

    /** Forward `batch-nodes` cell edit pushing `ops-side` to row 5. */
    const cellEdit = executeEditCommand(root, 'batch-nodes', {
      layout: 'ops-board',
      action: 'set-layer',
      layer: 'layout',
      values: {
        'ops-main': { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 4 },
        'ops-side': { colStart: 9, colSpan: 4, rowStart: 5, rowSpan: 4 },
        'ops-log': { colStart: 1, colSpan: 12, rowStart: 9, rowSpan: 2 }
      }
    }) as IUndoEditResult
    expect(cellEdit.previousValues).toEqual({
      'ops-main': BOARD.main,
      'ops-side': BOARD.side,
      'ops-log': BOARD.log
    })

    // Undo in reverse order using the returned undo payloads.
    executeEditCommand(root, 'batch-nodes', {
      layout: 'ops-board',
      action: 'set-layer',
      layer: 'layout',
      values: cellEdit.previousValues
    })
    executeEditCommand(root, 'set-prop', {
      layout: 'ops-board',
      nodeId: 'ops-side',
      name: 'axis',
      value: propEdit.previousValue
    })

    expectOxfmtStable(layoutFile)
    expect(readFileSync(layoutFile, 'utf8')).toBe(baseline)
  })

  it('throws a coded error when both page and layout are provided or when neither is provided', () => {
    /** Temporary project root whose files must stay untouched across rejected commands. */
    const root = createLayoutEditProject()
    /** Snapshot of `pages/orders.json` before invalid target calls. */
    const ordersBefore = readFileSync(join(root, 'pages/orders.json'), 'utf8')
    /** Snapshot of `layouts/ops-board.ts` before invalid target calls. */
    const layoutBefore = readFileSync(join(root, 'layouts/ops-board.ts'), 'utf8')

    /**
     * Tree commands tested for target-exclusivity and missing-target validation (bounded 5-command
     * list).
     */
    const invalidCommandPayloads: readonly (readonly [
      string,
      Readonly<Record<string, unknown>>
    ])[] = [
      ['set-prop', { nodeId: 'orders-body', name: 'title', value: 'Conflict' }],
      ['set-layer', { nodeId: 'orders-body', layer: 'className', value: 'p-4' }],
      ['add-node', { parentId: 'orders-body', node: { id: 'extra-node', part: 'native-panel' } }],
      ['remove-node', { nodeId: 'orders-note' }],
      [
        'batch-nodes',
        { action: 'set-prop', nodeIds: ['orders-body'], name: 'title', value: 'Conflict' }
      ]
    ]

    // Bounded 5-entry list covering every required tree command.
    for (const [command, basePayload] of invalidCommandPayloads) {
      expectCodedEditError(root, command, {
        ...basePayload,
        page: 'orders',
        layout: 'ops-board'
      })
      expectCodedEditError(root, command, basePayload)
    }

    expect(readFileSync(join(root, 'pages/orders.json'), 'utf8')).toBe(ordersBefore)
    expect(readFileSync(join(root, 'layouts/ops-board.ts'), 'utf8')).toBe(layoutBefore)
  })
})
