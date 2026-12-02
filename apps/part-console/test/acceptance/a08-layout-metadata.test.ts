/**
 * Acceptance A08 (metadata) — custom layouts as agent-readable metadata (Addendum 39 §2–§3): a
 * hand-written layout in the designed format is checked, queried, edited and generated through the
 * `partom` CLI on a local copy of the Demo, the way an agent works after a pull. No browser; runs
 * in seconds. Reviewer-owned; do not edit.
 *
 * Designed format (Addendum 39 §2): `defineLayout({ title, slots, root })`. The root node uses
 * `layout:grid`; each region is a child using `layout:card-region`, `layout:native-region` or
 * `layout:scale-region`. Cell geometry is the node `layout` layer (`colStart`, `colSpan`,
 * `rowStart`, `rowSpan`); grid settings are the container's `layout` layer (`display`, `columns`,
 * `rowHeight`, `gap` token). Each region holds one slot placeholder; the primary region's slot is
 * `content`, which receives the page root.
 */
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REPO_ROOT } from './harness.ts'

/** The partom CLI entry run from source. */
const CLI = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')

/** Local copy of the Demo for the current test. */
let root = ''

/** One region cell in grid units (1-based, as CSS grid lines are). */
type ICell = { colStart: number; colSpan: number; rowStart: number; rowSpan: number }

/** Cells of the reference board: main 8×4 card, side 4×4 scale, log 12×2 native. */
const BOARD: Record<'main' | 'side' | 'log', ICell> = {
  main: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
  side: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
  log: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 }
}

/** Source of `layouts/ops-board.ts` in the designed format, with optional cell overrides. */
function layoutSource(cells: Partial<typeof BOARD> = {}): string {
  const c = { ...BOARD, ...cells }
  return `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { $t: 'layouts:opsBoard' },
  slots: { content: { required: true }, side: {}, log: {} },
  root: {
    id: 'ops-grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'layout:card-region',
        aria: { label: { $t: 'layouts:opsMain' } },
        data: { panel: 'orders' },
        layout: ${JSON.stringify(c.main)},
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'layout:scale-region',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { $t: 'layouts:opsSide' } },
        layout: ${JSON.stringify(c.side)},
        children: [{ slot: 'side' }]
      },
      {
        id: 'ops-log',
        part: 'layout:native-region',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: ${JSON.stringify(c.log)},
        children: [{ slot: 'log' }]
      }
    ]
  }
})
`
}

/** Messages unit for the layout's title and region labels. */
const MESSAGES = `import { defineMessages } from '@migaia/part-host'

/** Localized names of the ops board layout and its regions. */
export const layoutMessages = {
  en: { opsBoard: 'Ops board', opsMain: 'Main', opsSide: 'Side', opsLog: 'Log' },
  zh: { opsBoard: '运营看板', opsMain: '主内容', opsSide: '侧栏', opsLog: '日志' }
} as const

/** Message catalog unit registering the \`layouts\` namespace. */
export default defineMessages({ defaultLocale: 'en', catalogs: 'layoutMessages' })
`

/** Writes a project-relative file in the local Demo copy. */
function put(rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Runs the partom CLI on the local Demo copy; returns exit status and combined output. */
function partom(...args: string[]): { status: number | null; out: string } {
  const run = spawnSync('bun', [CLI, ...args, '--project', root], { encoding: 'utf8' })
  return { status: run.status, out: `${run.stdout}${run.stderr}` }
}

/** Runs a graph query and parses its JSON result. */
function graph(...args: string[]): Record<string, unknown> {
  const run = partom('graph', ...args)
  expect(run.status, `partom graph ${args.join(' ')}:\n${run.out}`).toBe(0)
  return JSON.parse(run.out) as Record<string, unknown>
}

/** Messages reported by `partom check` (strict when asked). */
function checkMessages(strict: boolean): { ok: boolean; messages: string[] } {
  const run = partom('check', ...(strict ? ['--strict'] : []))
  return {
    ok: /"ok": true/.test(run.out),
    messages: run.out.match(/"message": "(?:[^"\\]|\\.)*"/g) ?? []
  }
}

/** Check messages that name every one of `ids` and are not about an unknown part. */
function findingsNaming(messages: readonly string[], ...ids: string[]): string[] {
  return messages.filter((m) => !/unknown part/.test(m) && ids.every((id) => m.includes(id)))
}

/** Concatenated text of every generated source under `.generated`. */
function generatedText(): string {
  const out: string[] = []
  const stack = [join(root, '.generated')]
  while (stack.length > 0) {
    const dir = stack.pop() as string
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (/\.(tsx?|css)$/.test(entry.name)) out.push(readFileSync(full, 'utf8'))
    }
  }
  return out.join('\n')
}

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'a08-meta-')), 'demo')
  cpSync(join(REPO_ROOT, 'examples/orders-app'), root, { recursive: true })
  put('layouts/ops-board.ts', layoutSource())
  put('messages/layouts.ts', MESSAGES)
  const orders = JSON.parse(readFileSync(join(root, 'pages/orders.json'), 'utf8')) as Record<
    string,
    unknown
  >
  put('pages/orders.json', `${JSON.stringify({ ...orders, layout: 'ops-board' }, null, 2)}\n`)
})

afterEach(() => {
  rmSync(dirname(root), { recursive: true, force: true })
})

describe('A08 custom layouts as metadata', () => {
  it('accepts the designed format under the strict check', () => {
    const result = checkMessages(true)
    expect(result.messages).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('reports overlapping and out-of-bounds cells by region id', () => {
    put('layouts/ops-board.ts', layoutSource({ log: { ...BOARD.log, rowStart: 4 } }))
    const overlap = checkMessages(false)
    expect(overlap.ok).toBe(false)
    expect(findingsNaming(overlap.messages, 'ops-log', 'ops-main')).toHaveLength(1)
    put('layouts/ops-board.ts', layoutSource({ side: { ...BOARD.side, colSpan: 6 } }))
    const outside = checkMessages(false)
    expect(outside.ok).toBe(false)
    // The finding names the region and the grid's column count it leaves.
    expect(findingsNaming(outside.messages, 'ops-side', '12')).toHaveLength(1)
  })

  it('answers a node query on a region with its part, props and cell', () => {
    const node = graph('node', 'ops-side') as {
      part?: { key?: string }
      props?: Record<string, unknown>
      layout?: Record<string, unknown>
    }
    expect(node.part?.key).toBe('part:layout:scale-region')
    expect(node.props).toMatchObject({ axis: 'x', minWidth: 200 })
    expect(node.layout).toMatchObject(BOARD.side)
  })

  it('declares every region kind as a typed part', () => {
    for (const id of [
      'layout:grid',
      'layout:card-region',
      'layout:native-region',
      'layout:scale-region'
    ])
      graph('part', id)
    const scale = JSON.stringify(graph('part', 'layout:scale-region'))
    for (const prop of ['axis', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'step'])
      expect(scale, `scale-region prop ${prop}`).toContain(`"${prop}"`)
    expect(scale).toMatch(/"axis"[\s\S]*?"x"[\s\S]*?"y"/)
  })

  it('lets edit commands change region props and cells, and the check follows', () => {
    const setProp = partom(
      'edit',
      'set-prop',
      JSON.stringify({ layout: 'ops-board', nodeId: 'ops-side', name: 'axis', value: 'y' })
    )
    expect(setProp.status, setProp.out).toBe(0)
    expect((graph('node', 'ops-side') as { props?: unknown }).props).toMatchObject({ axis: 'y' })
    expect(readFileSync(join(root, 'layouts/ops-board.ts'), 'utf8')).toMatch(
      /axis["']?\s*:\s*["']y["']/
    )

    // Widening the side region into the main region is caught by the check.
    const widen = partom(
      'edit',
      'set-layer',
      JSON.stringify({
        layout: 'ops-board',
        nodeId: 'ops-side',
        layer: 'layout',
        value: { colStart: 7, colSpan: 6, rowStart: 1, rowSpan: 4 }
      })
    )
    expect(widen.status, widen.out).toBe(0)
    expect(findingsNaming(checkMessages(false).messages, 'ops-side', 'ops-main')).toHaveLength(1)
    const shrink = partom(
      'edit',
      'set-layer',
      JSON.stringify({
        layout: 'ops-board',
        nodeId: 'ops-main',
        layer: 'layout',
        value: { colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 4 }
      })
    )
    expect(shrink.status, shrink.out).toBe(0)
    expect(checkMessages(true).messages).toEqual([])
  })

  it('generates static CSS grid classes, a narrow single column and no layout script', () => {
    const run = partom('generate')
    expect(run.status, run.out).toBe(0)
    const code = generatedText()
    for (const cls of [
      'grid-cols-12',
      'auto-rows-[80px]',
      'gap-4',
      'col-start-1',
      'col-span-8',
      'row-start-1',
      'row-span-4',
      'col-start-9',
      'col-span-4',
      'col-span-12',
      'row-start-5',
      'row-span-2'
    ])
      expect(code, `class ${cls}`).toMatch(
        new RegExp(`["'\\s]${cls.replace(/[[\]]/g, '\\$&')}["'\\s]`)
      )
    // Narrow screens: one column, placements reset (reading order).
    expect(code).toMatch(/\b[\w-]+:grid-cols-1\b/)
    expect(code).toMatch(/\b[\w-]+:col-(?:start-auto|span-full)\b/)
    // The cells are classes, never inline geometry.
    expect(code).not.toMatch(/grid(?:Column|Row)(?:Start|End)?\s*:/)
    expect(code).not.toMatch(/gridTemplateColumns\s*:/)
  })
})
