/**
 * "Save as fragment" and fragment parameters as edit commands:
 *
 * - `wrap-fragment` with `mode: 'extract'` moves one node, or several siblings under a stack, into
 *   `fragments/<id>.json` with a title, and leaves one instance node with the first node's id;
 * - An existing fragment id, siblings from different parents and a missing title are refused before
 *   any write; the old wrap mode is unchanged;
 * - `set-unit-config` with `kind: 'fragment'` edits the fragment's top-level fields and never its
 *   `root`;
 * - Tree commands address a fragment's tree as page `fragment:<id>`.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { executeEditCommand } from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Node shape read back from metadata files. */
type INode = {
  id: string
  part: string
  fragment?: string
  props?: Record<string, unknown>
  children?: INode[]
}

/** Fragment file shape. */
type IFragmentFile = {
  id: string
  title?: unknown
  props?: Record<string, unknown>
  slots?: Record<string, unknown>
  root: INode
}

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Text of a project-relative file. */
function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

/** Parsed `fragments/<id>.json`. */
function fragment(id: string): IFragmentFile {
  return JSON.parse(read(`fragments/${id}.json`)) as IFragmentFile
}

/** Children of the `toolbar` node of `pages/orders.json`. */
function toolbar(): INode[] {
  /** Page root. */
  const page = JSON.parse(read('pages/orders.json')) as { root: INode }
  return (page.root.children ?? [])[0]?.children ?? []
}

/** Runs one edit and returns its thrown error, or `undefined` when it succeeded. */
function failure(
  command: string,
  payload: Record<string, unknown>
): { code?: string; message: string } | undefined {
  try {
    executeEditCommand(root, command, payload)
    return undefined
  } catch (error) {
    return error as { code?: string; message: string }
  }
}

/** Localized title used by the extract cases. */
const TITLE = { zh: '操作', en: 'Actions' }

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fragment-extract-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put(
    'pages/orders.json',
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      root: {
        id: 'layout',
        part: 'shadcn:stack',
        children: [
          {
            id: 'toolbar',
            part: 'shadcn:stack',
            children: [
              { id: 'reload', part: 'shadcn:button', props: { label: { $t: 'orders.reload' } } },
              { id: 'show-paid', part: 'shadcn:button' },
              { id: 'export', part: 'shadcn:button' }
            ]
          },
          { id: 'list', part: 'shadcn:stack' }
        ]
      }
    })
  )
  put(
    'fragments/taken.json',
    JSON.stringify({ id: 'taken', root: { id: 'r', part: 'shadcn:card' } })
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('wrap-fragment extract', () => {
  it('moves one node into a titled fragment and keeps its id on the instance', () => {
    const result = executeEditCommand(root, 'wrap-fragment', {
      page: 'orders',
      mode: 'extract',
      nodeId: 'reload',
      fragmentId: 'reload-block',
      title: TITLE
    })
    expect(fragment('reload-block')).toEqual({
      id: 'reload-block',
      title: TITLE,
      root: { id: 'reload', part: 'shadcn:button', props: { label: { $t: 'orders.reload' } } }
    })
    expect(toolbar()[0]).toEqual({ id: 'reload', part: '', fragment: 'reload-block' })
    expect(toolbar().map((n) => n.id)).toEqual(['reload', 'show-paid', 'export'])
    expect(result.files).toContain(join(root, 'fragments', 'reload-block.json'))
  })

  it('moves siblings under a stack root in tree order', () => {
    executeEditCommand(root, 'wrap-fragment', {
      page: 'orders',
      mode: 'extract',
      nodeIds: ['export', 'reload'],
      fragmentId: 'order-actions',
      title: TITLE
    })
    const created = fragment('order-actions')
    expect(created.root.part).toBe('shadcn:stack')
    expect((created.root.children ?? []).map((c) => c.id)).toEqual(['reload', 'export'])
    expect(toolbar().map((n) => n.id)).toEqual(['reload', 'show-paid'])
    expect(toolbar()[0].fragment).toBe('order-actions')
  })

  it('refuses a taken id, non-siblings and a missing title without writing', () => {
    const before = read('pages/orders.json')
    for (const payload of [
      { nodeId: 'reload', fragmentId: 'taken', title: TITLE },
      { nodeIds: ['reload', 'list'], fragmentId: 'mixed', title: TITLE },
      { nodeId: 'reload', fragmentId: 'untitled' }
    ]) {
      const error = failure('wrap-fragment', { page: 'orders', mode: 'extract', ...payload })
      expect(error?.code, JSON.stringify(payload)).toBe('EDIT_INVALID_COMMAND')
    }
    expect(read('pages/orders.json')).toBe(before)
    expect(fragment('taken').root.id).toBe('r')
    expect(existsSync(join(root, 'fragments', 'mixed.json'))).toBe(false)
    expect(existsSync(join(root, 'fragments', 'untitled.json'))).toBe(false)
  })

  it('keeps the old wrap mode', () => {
    executeEditCommand(root, 'wrap-fragment', {
      page: 'orders',
      nodeId: 'reload',
      fragmentId: 'boxed',
      wrapperId: 'reload-wrap'
    })
    expect(toolbar()[0]).toMatchObject({ id: 'reload-wrap', fragment: 'boxed' })
    expect(fragment('boxed').slots).toEqual({ content: { required: true } })
  })
})

describe('fragment config and tree', () => {
  it('edits top-level fragment fields and never the root', () => {
    put(
      'fragments/card.json',
      JSON.stringify({
        id: 'card',
        title: TITLE,
        props: { label: 'text' },
        root: { id: 'r', part: 'shadcn:card', props: { label: 'Hi' } }
      })
    )
    const rootBefore = JSON.stringify(fragment('card').root)
    executeEditCommand(root, 'set-unit-config', {
      kind: 'fragment',
      id: 'card',
      config: { props: { label: 'text', tone: 'string' } },
      merge: true
    })
    expect(fragment('card').props).toEqual({ label: 'text', tone: 'string' })
    expect(fragment('card').title).toEqual(TITLE)
    expect(JSON.stringify(fragment('card').root)).toBe(rootBefore)

    executeEditCommand(root, 'set-unit-config', {
      kind: 'fragment',
      id: 'card',
      config: { props: null },
      merge: true
    })
    expect('props' in fragment('card')).toBe(false)

    const before = read('fragments/card.json')
    expect(
      failure('set-unit-config', {
        kind: 'fragment',
        id: 'card',
        config: { root: { id: 'x', part: 'shadcn:text' } },
        merge: true
      })?.code
    ).toBe('EDIT_INVALID_COMMAND')
    expect(read('fragments/card.json')).toBe(before)
    expect(
      failure('set-unit-config', { kind: 'fragment', id: 'nope', config: {}, merge: true })?.code
    ).toBe('EDIT_TARGET_NOT_FOUND')
  })

  it('runs tree commands on page fragment:<id>', () => {
    const result = executeEditCommand(root, 'add-node', {
      page: 'fragment:taken',
      parentId: 'r',
      node: { id: 'inside', part: 'shadcn:text' }
    })
    expect(fragment('taken').root.children?.map((c) => c.id)).toEqual(['inside'])
    expect(result.files).toEqual([join(root, 'fragments', 'taken.json')])
    expect(
      failure('add-node', {
        page: 'fragment:nope',
        parentId: 'r',
        node: { id: 'x', part: 'shadcn:text' }
      })?.code
    ).toBe('EDIT_TARGET_NOT_FOUND')
  })
})
