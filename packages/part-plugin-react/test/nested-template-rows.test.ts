/**
 * A list template inside a row of another list template reads its rows from the outer row with
 * `{ $item: field }`. Each inner row then binds its own fields, so a card can list its package tags
 * without a dedicated part.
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

/** Part source with `component` name; it renders its text prop and children. */
function part(component: string): string {
  return `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: '${component}', props: { text: 'string' }, events: [], container: true })\nexport function ${component}(props: { text?: string; children?: unknown }) { return props.children ?? props.text ?? null }\n`
}

/** Generates page `cards` (cards whose tags come from each card row) and returns its source. */
async function emitCards(): Promise<string> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-nested-rows-'))
  roots.push(root)
  write(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'cards' }))
  write(root, 'parts/box/index.tsx', part('Box'))
  write(root, 'parts/label/index.tsx', part('Label'))
  write(
    root,
    'stores/catalog.ts',
    `import { defineStore } from '@migaia/part-host'\nexport const initial = { cards: [{ id: 'a', tags: [{ id: 'x', name: 'X' }] }] }\nexport default defineStore({ initial: 'initial' })\n`
  )
  write(
    root,
    'pages/cards.json',
    JSON.stringify({
      id: 'cards',
      route: '/',
      root: {
        id: 'cards-grid',
        part: 'box',
        template: { rows: { store: 'catalog', select: 'cards' }, itemKey: 'id' },
        children: [
          {
            id: 'cards-tags',
            part: 'box',
            template: { rows: { $item: 'tags' }, itemKey: 'id' },
            children: [{ id: 'cards-tag', part: 'label', props: { text: { $item: 'name' } } }]
          }
        ]
      }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'cards.tsx'), 'utf8')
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

describe('nested list templates', () => {
  it('reads inner rows from the outer row and keys each inner row by its own field', async () => {
    /** Generated block of the inner list. */
    const block = nodeBlock(await emitCards(), 'cards-tags')
    expect(block).toContain('const tplRows = (item as any)?.["tags"]')
    expect(block).toContain(
      '.map((item, itemIndex) => <Node_cards_tag key={String((item as any)?.["id"] ?? itemIndex)} item={item} itemIndex={itemIndex} />)'
    )
  })
})
