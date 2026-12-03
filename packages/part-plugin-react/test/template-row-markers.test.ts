/**
 * Dev markers inside a list template: every node of a row carries its `data-address` and the row
 * position `data-item-index`, so an agent names one rendered row. A part that marks itself through
 * `attrs` (a table row, which must stay a direct child of its body) gets the markers on its own
 * root instead of a wrapper `<div>`. Prod output keeps no marker.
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

/** Part source with `component` name and `extra` config fields. */
function part(component: string, extra: string): string {
  return `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: '${component}', props: { text: 'string' }, events: [], container: true${extra} })\nexport function ${component}(props: { children?: unknown }) { return props.children ?? null }\n`
}

/** Generates page `list` (a body whose rows are `row` > `cell`) and returns its module source. */
async function emitList(dev: boolean): Promise<string> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-row-markers-'))
  roots.push(root)
  write(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'rows' }))
  write(root, 'parts/body/index.tsx', part('Body', ''))
  write(root, 'parts/row/index.tsx', part('Row', ", marker: 'attrs'"))
  write(root, 'parts/cell/index.tsx', part('Cell', ''))
  write(
    root,
    'stores/orders.ts',
    `import { defineStore } from '@migaia/part-host'\nexport const initial = { rows: [{ id: 'a', name: 'A' }] }\nexport default defineStore({ initial: 'initial' })\n`
  )
  write(
    root,
    'pages/list.json',
    JSON.stringify({
      id: 'list',
      route: '/',
      root: {
        id: 'list-body',
        part: 'body',
        template: { rows: { store: 'orders', select: 'rows' }, itemKey: 'id' },
        children: [
          {
            id: 'list-row',
            part: 'row',
            children: [{ id: 'list-cell', part: 'cell', props: { text: { $item: 'name' } } }]
          }
        ]
      }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'list.tsx'), 'utf8')
}

/** Generated block of node `id`, up to the next node block. */
function nodeBlock(source: string, id: string): string {
  /** Start of the node's doc comment. */
  const start = source.indexOf(`"${id}" · part`)
  expect(start, id).toBeGreaterThanOrEqual(0)
  /** Start of the next node's doc comment. */
  const next = source.indexOf(' · part ', start + id.length + 10)
  return source.slice(start, next === -1 ? undefined : next)
}

describe('template row markers', () => {
  it('marks a row part that carries attrs on its own root, with the row index', async () => {
    const block = nodeBlock(await emitList(true), 'list-row')
    expect(block).toContain('"data-address": "node:list/list-row"')
    expect(block).toContain('"data-item-index": itemIndex')
    expect(block).not.toContain('<div data-node="list-row"')
  })

  it('marks a node inside a row with a wrapper carrying the row index', async () => {
    const block = nodeBlock(await emitList(true), 'list-cell')
    expect(block).toContain('data-address="node:list/list-cell"')
    expect(block).toContain('data-item-index={nodeProps.itemIndex}')
  })

  it('keeps prod rows free of markers', async () => {
    const source = await emitList(false)
    expect(source).not.toContain('data-address')
    expect(source).not.toContain('data-item-index')
  })
})
