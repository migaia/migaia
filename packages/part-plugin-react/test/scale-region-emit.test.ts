/**
 * Scale-region versus static-region code generation for custom grid layouts:
 *
 * - Generating a project using plugin `'layout'` with only `layout:grid`, `layout:card-region`, and
 *   `layout:native-region` emits zero `LayoutScaleRegion` or splitter imports, zero React
 *   state/effect/ref/callback hooks, zero event listeners or observer hooks, and zero inline
 *   `style={{` objects.
 * - Adding a `layout:scale-region` node (`id: 'ops-side'` in `layouts/ops-board.ts`) imports
 *   `LayoutScaleRegion`, passes `storageKey="layout:ops-board/ops-side"`, and wires `on: { resize
 *   }` through the generated component event-chain handler prop (`onResize={onResize}`) rather than
 *   a DOM observer wrapper.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Options controlling whether `layouts/ops-board.ts` includes the `ops-side` scale region. */
type IEmitBoardOptions = {
  readonly includeScaleRegion: boolean
}

/** Writes UTF-8 `text` at project-relative `relPath`, creating parent directories. */
function putFile(root: string, relPath: string, text: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, text, 'utf8')
}

/** Builds `layouts/ops-board.ts` either without or with the `ops-side` `layout:scale-region` node. */
function buildOpsBoardSource(options: IEmitBoardOptions): string {
  if (!options.includeScaleRegion) {
    return `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
  slots: { content: { required: true }, log: {} },
  root: {
    id: 'ops-grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'layout:card-region',
        aria: { label: { $t: 'layouts:opsMain' } },
        layout: { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-log',
        part: 'layout:native-region',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 },
        children: [{ slot: 'log' }]
      }
    ]
  }
})
`
  }

  return `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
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
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'layout:scale-region',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { $t: 'layouts:opsSide' } },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        on: {
          resize: {
            steps: [
              {
                dispatch: { store: 'resize-log', type: 'recordResize' },
                payload: { detail: { $event: true } }
              }
            ]
          }
        },
        children: [{ slot: 'side' }]
      },
      {
        id: 'ops-log',
        part: 'layout:native-region',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 },
        children: [{ slot: 'log' }]
      }
    ]
  }
})
`
}

/** Creates a project configured with `plugins: ['layout']` and generates `pages/orders.tsx`. */
async function emitBoardPage(options: IEmitBoardOptions): Promise<{
  readonly pageSource: string
  readonly findingsCount: number
}> {
  /** Fresh temporary project root registered for cleanup. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-scale-region-emit-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(
    root,
    'part.config.ts',
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout'] })\n`
  )
  putFile(
    root,
    'parts/note-box/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'NoteBox', props: {}, events: [] })\nexport function NoteBox() { return null }\n`
  )
  putFile(
    root,
    'messages/layouts.ts',
    `import { defineMessages } from '@migaia/part-host'\nexport const layoutMessages = {\n  en: { opsMain: 'Main', opsSide: 'Side', opsLog: 'Log' },\n  zh: { opsMain: '主内容', opsSide: '侧栏', opsLog: '日志' }\n} as const\nexport default defineMessages({ defaultLocale: 'en', catalogs: 'layoutMessages' })\n`
  )
  if (options.includeScaleRegion) {
    putFile(
      root,
      'stores/resize-log.ts',
      `import { defineStore } from '@migaia/part-host'\nexport const initial = { detail: null as unknown }\nexport function reducer(state: { detail: unknown }, action: { type: string; payload?: { detail?: unknown } }) {\n  if (action.type === 'recordResize') return { detail: action.payload?.detail ?? null }\n  return state\n}\nexport default defineStore({ initial: 'initial', reducer: 'reducer', actions: { recordResize: ['detail'] } })\n`
    )
  }
  putFile(root, 'layouts/ops-board.ts', buildOpsBoardSource(options))
  putFile(
    root,
    'pages/orders.json',
    `${JSON.stringify(
      {
        id: 'orders',
        route: '/orders',
        layout: 'ops-board',
        root: { id: 'orders-body', part: 'note-box' }
      },
      null,
      2
    )}\n`
  )

  /** Scanned project metadata with the `layout` plugin active. */
  const project = await scanProject(root)
  /** Validation findings reported by `checkProject`. */
  const findings = checkProject(project)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
  return {
    pageSource: readFileSync(join(outDir, 'pages', 'orders.tsx'), 'utf8'),
    findingsCount: findings.length
  }
}

describe('scale region selective script and event-chain emission', () => {
  it('emits no scale/splitter import, no state or effect hooks, no listeners, and no inline styles for grid, card, and native regions only', async () => {
    /**
     * Generated output for a layout using only `layout:grid`, `layout:card-region`, and
     * `layout:native-region`.
     */
    const emitted = await emitBoardPage({ includeScaleRegion: false })
    expect(emitted.findingsCount).toBe(0)
    expect(emitted.pageSource).toContain('LayoutGrid')
    expect(emitted.pageSource).toContain('LayoutCardRegion')
    expect(emitted.pageSource).toContain('LayoutNativeRegion')
    expect(emitted.pageSource).not.toContain('LayoutScaleRegion')
    expect(emitted.pageSource).not.toContain('LayoutSplitter')
    expect(emitted.pageSource).not.toContain('SplitterDragSession')
    expect(emitted.pageSource).not.toMatch(
      /\buse(?:State|Effect|LayoutEffect|Ref|Callback|SyncExternalStore)\b/
    )
    expect(emitted.pageSource).not.toMatch(
      /\b(?:addEventListener|useObserverEvent|useGestureEvent)\b/
    )
    expect(emitted.pageSource).not.toMatch(/\bon[A-Z]\w+\s*=/)
    expect(emitted.pageSource).not.toContain('style={{')
    expect(emitted.pageSource).not.toMatch(/\bstyle=\{/)
  })

  it('imports LayoutScaleRegion, passes storageKey="layout:ops-board/ops-side", and wires on.resize through the event-chain handler', async () => {
    /** Generated output when `ops-side` (`layout:scale-region`) is added with an `on.resize` chain. */
    const emitted = await emitBoardPage({ includeScaleRegion: true })
    expect(emitted.findingsCount).toBe(0)
    expect(emitted.pageSource).toMatch(/\bimport\b[\s\S]*?\bLayoutScaleRegion\b/)
    expect(emitted.pageSource).toMatch(
      /storageKey=(?:\{"layout:ops-board\/ops-side"\}|"layout:ops-board\/ops-side")/
    )
    expect(emitted.pageSource).toContain('recordResize')
    expect(emitted.pageSource).toMatch(/\bconst\s+onResize\s*=\s*use(?:Callback|Memo)\(/)
    expect(emitted.pageSource).toContain('onResize={onResize}')
    expect(emitted.pageSource).not.toContain('useObserverEvent')
    expect(emitted.pageSource).not.toContain('style={{')
  })
})
