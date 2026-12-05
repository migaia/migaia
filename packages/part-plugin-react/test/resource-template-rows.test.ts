/**
 * A list template whose rows bind a resource operation without a path (`{ resource: 'api.list' }`)
 * iterates the operation result. The binding reads the request snapshot, so the rows are the
 * snapshot's `data`; a snapshot itself is never a list, and iterating it would render no rows.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Writes `text` at `rel` under `root`, creating folders. */
function write(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Generates page `rows` whose list reads `rows` and returns its source. */
async function emitRows(rows: Record<string, string>): Promise<string> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-resource-rows-'))
  roots.push(root)
  write(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'rows' }))
  write(
    root,
    'parts/box/index.tsx',
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: [], container: true })\nexport function Box(props: { text?: string; children?: unknown }) { return props.children ?? props.text ?? null }\n`
  )
  write(
    root,
    'resources/api.ts',
    `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'listRows' }, reads: ['list'] })\nexport async function listRows(): Promise<{ id: string; name: string }[]> { return [] }\n`
  )
  write(
    root,
    'pages/rows.json',
    JSON.stringify({
      id: 'rows',
      route: '/',
      root: {
        id: 'rows-list',
        part: 'box',
        template: { rows, itemKey: 'id' },
        children: [{ id: 'rows-name', part: 'box', props: { text: { $item: 'name' } } }]
      }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'rows.tsx'), 'utf8')
}

/** Right-hand side of the generated `tplRows` declaration. */
function rowsExpr(source: string): string {
  /** Declaration match. */
  const match = /const tplRows = (.+)/.exec(source)
  expect(match, 'tplRows declaration').not.toBeNull()
  return (match as RegExpExecArray)[1] as string
}

describe('resource list template rows', () => {
  it('iterates the data of the snapshot for an operation without a path', async () => {
    expect(rowsExpr(await emitRows({ resource: 'api.list' }))).toMatch(
      /^\(?useResource\(read_api_list\)\)?\??\.data$/
    )
  })

  it('keeps an explicit data path as written', async () => {
    expect(rowsExpr(await emitRows({ resource: 'api.list', select: 'data' }))).toMatch(
      /^useResourceSelect\(read_api_list, sel_res_data\)$/
    )
  })
})
