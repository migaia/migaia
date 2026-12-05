/**
 * Named slots are edited like children: `add-node` and `move-node` take `slot` to place a node in
 * `node.slots[slot]` of a part or fragment instance that declares it. A slot holds one node; an
 * undeclared slot, a full slot and a slot edit without the project catalog are refused before any
 * write. Slotted nodes are found, moved, removed and counted for id uniqueness like children, the
 * graph lists a part's slots and walks slotted nodes, and fragment expansion reaches into part
 * slots.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  editOptionsFor,
  executeEditCommand,
  expandPageTree,
  queryNode,
  queryPart,
  scanProject,
  type IPageNode
} from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Node shape read back from `pages/home.json`. */
type INode = {
  id: string
  part: string
  fragment?: string
  children?: INode[]
  slots?: Record<string, INode>
  props?: Record<string, unknown>
}

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Source of a local part `parts/<id>/index.tsx` with an optional slot list. */
function partSource(component: string, slots?: readonly string[]): string {
  /** Slot declaration text, empty when the part declares none. */
  const slotText = slots === undefined ? '' : `, slots: ${JSON.stringify(slots)}`
  return `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', container: true, props: {}, events: []${slotText} })
export function ${component}() { return null }
`
}

/** Text of `pages/home.json`. */
function pageText(): string {
  return readFileSync(join(root, 'pages/home.json'), 'utf8')
}

/** Root node of `pages/home.json`. */
function home(): INode {
  return (JSON.parse(pageText()) as { root: INode }).root
}

/** Child `index` of the page root. */
function childAt(index: number): INode {
  return (home().children ?? [])[index]
}

/** Runs one edit with the options `editOptionsFor` builds for its payload. */
async function run(command: string, payload: Record<string, unknown>): Promise<unknown> {
  return executeEditCommand(root, command, payload, await editOptionsFor(root, command, payload))
}

/** Runs one edit and returns its thrown error, or `undefined` when it succeeded. */
async function failure(
  command: string,
  payload: Record<string, unknown>
): Promise<{ code?: string; message: string } | undefined> {
  try {
    await run(command, payload)
    return undefined
  } catch (error) {
    return error as { code?: string; message: string }
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'part-slots-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put('parts/frame/index.tsx', partSource('Frame'))
  put('parts/panel/index.tsx', partSource('Panel', ['trigger']))
  put('parts/btn/index.tsx', partSource('Btn'))
  put(
    'fragments/boxed.json',
    JSON.stringify({
      id: 'boxed',
      slots: { body: {} },
      root: { id: 'box', part: 'btn', children: [{ slot: 'body' }] }
    })
  )
  put(
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'frame',
        part: 'frame',
        children: [
          { id: 'p1', part: 'panel' },
          { id: 'b1', part: '', fragment: 'boxed' }
        ]
      }
    })
  )
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('slot edits', () => {
  it('fills a declared part slot instead of the children', async () => {
    await run('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't1', part: 'btn' }
    })
    const panel = childAt(0)
    expect(panel.slots?.trigger?.id).toBe('t1')
    expect(panel.children ?? []).toEqual([])
  })

  it('refuses a full slot, an undeclared slot and a slot edit without the catalog', async () => {
    await run('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't1', part: 'btn' }
    })
    const before = pageText()
    const full = await failure('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't2', part: 'btn' }
    })
    expect(full?.code).toBe('EDIT_INVALID_COMMAND')
    expect(full?.message).toContain('t1')
    const undeclared = await failure('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'footer',
      node: { id: 't3', part: 'btn' }
    })
    expect(undeclared?.code).toBe('EDIT_INVALID_COMMAND')
    expect(undeclared?.message).toContain('trigger')
    const none = await failure('add-node', {
      page: 'home',
      parentId: 'frame',
      slot: 'trigger',
      node: { id: 't4', part: 'btn' }
    })
    expect(none?.code).toBe('EDIT_INVALID_COMMAND')
    expect(() =>
      executeEditCommand(root, 'add-node', {
        page: 'home',
        parentId: 'p1',
        slot: 'trigger',
        node: { id: 't5', part: 'btn' }
      })
    ).toThrow(expect.objectContaining({ code: 'EDIT_INVALID_COMMAND' }))
    const duplicate = await failure('add-node', {
      page: 'home',
      parentId: 'frame',
      node: { id: 't1', part: 'btn' }
    })
    expect(duplicate?.message).toContain('already exists')
    expect(pageText()).toBe(before)
  })

  it('treats a slot holding a part override as full', async () => {
    put(
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'p1', part: 'panel', slots: { trigger: { part: 'btn' } } }
      })
    )
    const before = pageText()
    const error = await failure('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't1', part: 'btn' }
    })
    expect(error?.code).toBe('EDIT_INVALID_COMMAND')
    expect(pageText()).toBe(before)
  })

  it('finds, moves and removes a slotted node like a child', async () => {
    await run('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't1', part: 'btn' }
    })
    await run('set-prop', { page: 'home', nodeId: 't1', name: 'label', value: 'Open' })
    expect(childAt(0).slots?.trigger?.props).toEqual({ label: 'Open' })

    const intoOwnSlot = await failure('move-node', { page: 'home', nodeId: 'p1', parentId: 't1' })
    expect(intoOwnSlot?.code).toBe('EDIT_INVALID_COMMAND')

    await run('move-node', { page: 'home', nodeId: 't1', parentId: 'frame' })
    expect(childAt(0).slots).toBeUndefined()
    expect(home().children?.map((c) => c.id)).toEqual(['p1', 'b1', 't1'])

    await run('move-node', { page: 'home', nodeId: 't1', parentId: 'p1', slot: 'trigger' })
    expect(childAt(0).slots?.trigger?.id).toBe('t1')
    expect(home().children?.map((c) => c.id)).toEqual(['p1', 'b1'])

    await run('remove-node', { page: 'home', nodeId: 't1' })
    expect(childAt(0).slots).toBeUndefined()
  })

  it('fills the slots a fragment instance declares', async () => {
    await run('add-node', {
      page: 'home',
      parentId: 'b1',
      slot: 'body',
      node: { id: 'inner', part: 'btn' }
    })
    expect(childAt(1).slots?.body?.id).toBe('inner')
    const wrong = await failure('add-node', {
      page: 'home',
      parentId: 'b1',
      slot: 'trigger',
      node: { id: 'x', part: 'btn' }
    })
    expect(wrong?.code).toBe('EDIT_INVALID_COMMAND')
    expect(wrong?.message).toContain('body')
  })
})

describe('slots in the graph and in expansion', () => {
  it('lists a part slots, walks slotted nodes and expands fragments inside part slots', async () => {
    await run('add-node', {
      page: 'home',
      parentId: 'p1',
      slot: 'trigger',
      node: { id: 't2', part: '', fragment: 'boxed' }
    })
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(queryPart(graph, 'panel')?.part).toMatchObject({ slots: ['trigger'] })
    expect(queryNode(graph, 'home', 't2')).toBeDefined()

    expect(graph.problems).toEqual([])

    const expanded = expandPageTree(project, home() as unknown as IPageNode)
    const panel = expanded.children?.[0] as IPageNode
    expect((panel.slots?.trigger as IPageNode | undefined)?.part).toBe('btn')
  })
})

describe('slots written by hand', () => {
  it('reports a slot the part does not declare', async () => {
    put(
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'frame',
          part: 'frame',
          children: [{ id: 'p1', part: 'panel', slots: { footer: { id: 'f1', part: 'btn' } } }]
        }
      })
    )
    const graph = buildGraph(await scanProject(root))
    expect(graph.problems.some((p) => p.includes('footer') && p.includes('trigger'))).toBe(true)
  })
})
