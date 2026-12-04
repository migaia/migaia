/**
 * Console page heads are composed in metadata from shadcn parts: a `ts-page-head` row stack whose
 * first child is a column holding a level-1 `shadcn:heading` and, when present, a `shadcn:text`
 * subtitle styled by `ts-page-sub`. Actions sit in a trailing `ts-actions` stack.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Folder of console page metadata. */
const PAGES_DIR = resolve(fileURLToPath(new URL('../metadata/pages', import.meta.url)))

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly className?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Collects every node with `className` `ts-page-head` below `node` into `out`. */
function collectPageHeads(node: unknown, out: IPageNode[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectPageHeads(item, out)
    return
  }
  if (node === null || typeof node !== 'object') return
  if ((node as IPageNode).className === 'ts-page-head') out.push(node as IPageNode)
  for (const value of Object.values(node)) collectPageHeads(value, out)
}

/** Every composed page head across the console pages. */
function pageHeads(): IPageNode[] {
  /** Collected heads. */
  const heads: IPageNode[] = []
  for (const file of readdirSync(PAGES_DIR)) {
    if (file.endsWith('.json')) {
      collectPageHeads(JSON.parse(readFileSync(resolve(PAGES_DIR, file), 'utf8')), heads)
    }
  }
  return heads
}

/** Describes one head as part ids and classes, so a mismatch names the offending node. */
function describeHead(head: IPageNode): unknown {
  /** Title column. */
  const column = head.children?.[0]
  return {
    id: head.id,
    part: head.part,
    column: column?.part,
    title: [column?.children?.[0]?.part, column?.children?.[0]?.props?.level],
    subtitle: column?.children?.slice(1).map((child) => [child.part, child.className])
  }
}

describe('console page heads', () => {
  it('compose a level-1 heading and a ts-page-sub subtitle in a stack', () => {
    /** Heads found in metadata. */
    const heads = pageHeads()
    expect(heads.length).toBeGreaterThanOrEqual(20)
    for (const head of heads) {
      expect(describeHead(head)).toEqual({
        id: head.id,
        part: 'shadcn:stack',
        column: 'shadcn:stack',
        title: ['shadcn:heading', '1'],
        subtitle: (head.children?.[0]?.children ?? [])
          .slice(1)
          .map(() => ['shadcn:text', 'ts-page-sub'])
      })
    }
  })
})
