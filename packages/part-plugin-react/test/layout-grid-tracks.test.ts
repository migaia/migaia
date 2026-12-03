/**
 * Grid layout details the reviewer tests leave open: narrow screens read the regions in reading
 * order (by row, then column) whatever order the metadata lists them in, and a resizable region in
 * a generated grid makes its neighbours give way through the grid tracks. The container gets a
 * track template with a CSS custom property for the region's tracks, the region gets that
 * property's name, its storage key, and `edge="start"` when it is docked to the grid's far side.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary roots removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a project-relative file. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/**
 * Layout whose metadata lists the log row first and the side region before the main one; the side
 * region is resizable and docked to the right edge.
 */
const LAYOUT = `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  slots: { content: { required: true } },
  root: {
    id: 'ops-grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-log',
        part: 'layout:native-region',
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 }
      },
      {
        id: 'ops-side',
        part: 'layout:scale-region',
        props: { axis: 'x', minWidth: 200 },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 }
      },
      {
        id: 'ops-main',
        part: 'layout:card-region',
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      }
    ]
  }
})
`

/** Generates the board page and returns its source. */
async function emitBoard(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'tianshu-grid-tracks-'))
  tempDirs.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  put(
    root,
    'part.config.ts',
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout'] })\n`
  )
  put(
    root,
    'parts/note-box/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'NoteBox', props: {}, events: [] })\nexport function NoteBox() { return null }\n`
  )
  put(root, 'layouts/ops-board.ts', LAYOUT)
  put(
    root,
    'pages/orders.json',
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      layout: 'ops-board',
      root: { id: 'orders-body', part: 'note-box' }
    })
  )
  const project = await scanProject(root)
  expect(checkProject(project)).toEqual([])
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'orders.tsx'), 'utf8')
}

/** The JSX line that renders the grid container's children. */
function gridChildren(source: string): string {
  /** Line rendering `ops-grid`'s children. */
  const line = source
    .split('\n')
    .find((l) => l.includes('<Node_') && l.includes('ops_log') && l.includes('ops_main'))
  expect(line).toBeDefined()
  return line as string
}

describe('grid layout reading order and tracks', () => {
  it('renders grid regions in reading order: by row, then column', async () => {
    /** Children JSX of the grid container. */
    const line = gridChildren(await emitBoard())
    /** Position of each region in the rendered children (node ids are emitted as identifiers). */
    const at = (id: string) => line.indexOf(`__${id} />`)
    expect(at('ops_main')).toBeGreaterThan(-1)
    expect(at('ops_main')).toBeLessThan(at('ops_side'))
    expect(at('ops_side')).toBeLessThan(at('ops_log'))
  })

  it('lets the neighbours of a resizable region give way through the grid tracks', async () => {
    const source = await emitBoard()
    /** Tokens of the generated source. */
    const tokens = source.split(/[\s"'`]+/)
    // Columns 1-8 stay fluid; columns 9-12 follow the region's CSS custom property, defaulting to
    // the same fluid tracks until the user resizes it.
    expect(tokens).toContain(
      'md:grid-cols-[repeat(8,minmax(0,1fr))_var(--track-ops-side,repeat(4,minmax(0,1fr)))]'
    )
    expect(source).toMatch(/trackVar=(?:\{"--track-ops-side"\}|"--track-ops-side")/)
    expect(source).toMatch(/edge=(?:\{"start"\}|"start")/)
    expect(source).toMatch(
      /storageKey=(?:\{"layout:ops-board\/ops-side"\}|"layout:ops-board\/ops-side")/
    )
  })
})
