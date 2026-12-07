/**
 * Movable region generation: a `layout:drag-region` and a `layout:drag-scale-region` inside a
 * layout tree get `storageKey="layout:<layout id>/<node id>"` from the generator, like a scale
 * region, but no `trackVar` (a movable region leaves its cells, so it never sizes the grid tracks),
 * and the page holds no inline style.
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

/** Writes UTF-8 `text` at project-relative `relPath`, creating parent directories. */
function putFile(root: string, relPath: string, text: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, text, 'utf8')
}

/** Layout with a drag region and a drag-scale region side by side. */
const BOARD = `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '看板', en: 'Board' },
  slots: { content: { required: true }, side: {} },
  root: {
    id: 'board-grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'board-main',
        part: 'layout:drag-region',
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'board-side',
        part: 'layout:drag-scale-region',
        props: { axis: 'x', minWidth: 200 },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'side' }]
      }
    ]
  }
})
`

describe('movable region emission', () => {
  it('passes a storage key and no track variable to both movable regions', async () => {
    /** Fresh temporary project root. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-movable-region-emit-'))
    tempDirs.push(root)
    putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'board' }))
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
    putFile(root, 'layouts/board.ts', BOARD)
    putFile(
      root,
      'pages/orders.json',
      JSON.stringify({
        id: 'orders',
        route: '/orders',
        layout: 'board',
        root: { id: 'orders-body', part: 'note-box' }
      })
    )
    /** Scanned project. */
    const project = await scanProject(root)
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
    /** Output directory of the generated modules. */
    const outDir = join(root, '.generated')
    generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
    /** Generated page module. */
    const page = readFileSync(join(outDir, 'pages', 'orders.tsx'), 'utf8')
    expect(page).toMatch(/\bLayoutDragRegion\b/)
    expect(page).toMatch(/\bLayoutDragScaleRegion\b/)
    expect(page).toMatch(/storageKey=(?:\{"layout:board\/board-main"\}|"layout:board\/board-main")/)
    expect(page).toMatch(/storageKey=(?:\{"layout:board\/board-side"\}|"layout:board\/board-side")/)
    expect(page).not.toContain('trackVar')
    expect(page).not.toContain('style={{')
  })
})
