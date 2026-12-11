import { describe, expect, it } from 'vitest'
import { applyPageNodeCommand, type IMutablePageNode, type ISlotCatalog } from '../src/edit-tree.ts'
import { HostErrorCode } from '../src/error-code.ts'
import type { IPage, IPageNode } from '../src/scan-types.ts'

/** Page fixture: a root with two boxes, the first holding a child and a slotted node. */
function page(): IPage {
  return {
    id: 'home',
    path: 'pages/home.json',
    root: {
      id: 'root',
      part: 'box',
      children: [
        {
          id: 'a',
          part: 'box',
          children: [{ id: 'a1', part: 'text', props: { text: 'hi' } }],
          slots: { header: { id: 'h', part: 'text' }, footer: { part: 'text' } }
        },
        { id: 'b', part: 'box' }
      ]
    }
  } as unknown as IPage
}

/** Catalog accepting `header`, `footer` and `side` on every box. */
const CATALOG: ISlotCatalog = (node) => (node.part === 'box' ? ['header', 'footer', 'side'] : [])

/** Ids of `node`'s children. */
function childIds(node: IMutablePageNode | undefined): string[] {
  return (node?.children ?? []).map((c) => c.id)
}

/** Error code thrown by `fn`, or `undefined` when it does not throw. */
function codeOf(fn: () => unknown): string | undefined {
  try {
    fn()
  } catch (error) {
    return (error as { readonly code?: string }).code
  }
  return undefined
}

/** Message thrown by `fn`, or `''` when it does not throw. */
function messageOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** Error message of a `wrap-fragment` extract with `extra` payload fields. */
function extractError(extra: Readonly<Record<string, unknown>>): string {
  return messageOf(() =>
    applyPageNodeCommand(page(), 'wrap-fragment', { mode: 'extract', fragmentId: 'f', ...extra })
  )
}

/** Node `b` after `set-layer` sets layer `name` to `value`. */
function withLayer(name: string, value: unknown): IMutablePageNode | undefined {
  return applyPageNodeCommand(page(), 'set-layer', { nodeId: 'b', layer: name, value }).page.root
    .children?.[1]
}

describe('copy-node', () => {
  it('clones a subtree with fresh ids after the source or at an index', () => {
    /** Copy placed after the source. */
    const after = applyPageNodeCommand(page(), 'copy-node', { nodeId: 'a' })
    expect(after.affectedIds).toEqual(['a-copy'])
    expect(childIds(after.page.root)).toEqual(['a', 'a-copy', 'b'])
    /** The cloned subtree. */
    const clone = after.page.root.children?.[1]
    expect(childIds(clone)).toEqual(['a1-copy'])
    expect(clone?.slots?.header).toMatchObject({ id: 'h-copy' })
    // A part override in a slot has no id and is copied as is.
    expect(clone?.slots?.footer).toEqual({ part: 'text' })

    /** Copy with an explicit id into another parent at index 0. */
    const placed = applyPageNodeCommand(page(), 'copy-node', {
      nodeId: 'a1',
      parentId: 'b',
      newId: 'a1',
      index: 0
    })
    expect(placed.affectedIds).toEqual(['a1-2'])
    expect(childIds(placed.page.root.children?.[1])).toEqual(['a1-2'])

    /** Copy of a slotted node, appended to its parent's children. */
    const slotted = applyPageNodeCommand(page(), 'copy-node', { nodeId: 'h' })
    expect(childIds(slotted.page.root.children?.[0])).toEqual(['a1', 'h-copy'])
  })

  it('refuses unknown nodes, unknown parents and copying the root without a parent', () => {
    expect(codeOf(() => applyPageNodeCommand(page(), 'copy-node', { nodeId: 'zz' }))).toBe(
      HostErrorCode.EDIT_TARGET_NOT_FOUND
    )
    expect(messageOf(() => applyPageNodeCommand(page(), 'copy-node', { nodeId: 'root' }))).toBe(
      'edit command "copy-node": cannot copy root node without an explicit parentId'
    )
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'copy-node', { nodeId: 'a', parentId: 'zz' }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
    expect(codeOf(() => applyPageNodeCommand(page(), 'copy-node', {}))).toBe(
      HostErrorCode.EDIT_INVALID_COMMAND
    )
  })
})

describe('add-node, remove-node and move-node', () => {
  it('inserts after a sibling or at a clamped index, and refuses bad input', () => {
    /** Node inserted after `a`. */
    const after = applyPageNodeCommand(page(), 'add-node', {
      afterNodeId: 'a',
      node: { id: 'n', part: 'text' }
    })
    expect(childIds(after.page.root)).toEqual(['a', 'n', 'b'])
    /** Node appended at a clamped index. */
    const clamped = applyPageNodeCommand(page(), 'add-node', {
      parentId: 'b',
      index: 99.7,
      node: { id: 'n', part: 'text' }
    })
    expect(childIds(clamped.page.root.children?.[1])).toEqual(['n'])
    expect(
      messageOf(() => applyPageNodeCommand(page(), 'add-node', { parentId: 'b', node: [] }))
    ).toBe('edit command "add-node": missing required object "node"')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'add-node', { parentId: 'b', node: { part: 'x' } })
      )
    ).toBe('edit command "add-node": node.id must be a non-empty string')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'add-node', { parentId: 'b', node: { id: 'a1' } })
      )
    ).toBe('edit command "add-node": node "a1" already exists')
    expect(
      codeOf(() =>
        applyPageNodeCommand(page(), 'add-node', { afterNodeId: 'zz', node: { id: 'n' } })
      )
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'add-node', { afterNodeId: 'root', node: { id: 'n' } })
      )
    ).toBe('edit command "add-node": cannot insert sibling after page root node')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'add-node', { afterNodeId: 'h', node: { id: 'n' } })
      )
    ).toBe('edit command "add-node": "h" fills a slot, which holds one node')
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'add-node', { parentId: 'zz', node: { id: 'n' } }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
  })

  it('checks slots against the catalog before filling them', () => {
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'add-node', {
          parentId: 'b',
          slot: 'side',
          node: { id: 'n' }
        })
      )
    ).toBe('edit command "add-node": slot edits need the scanned project catalog')
    expect(
      codeOf(() =>
        applyPageNodeCommand(
          page(),
          'add-node',
          { parentId: 'b', slot: 'nope', node: { id: 'n' } },
          CATALOG
        )
      )
    ).toBe(HostErrorCode.EDIT_INVALID_COMMAND)
    expect(
      messageOf(() =>
        applyPageNodeCommand(
          page(),
          'add-node',
          { parentId: 'a', slot: 'footer', node: { id: 'n' } },
          CATALOG
        )
      )
    ).toBe('edit command "add-node": slot "footer" of "a" already holds "a part override"')
    /** Node added into an empty slot. */
    const filled = applyPageNodeCommand(
      page(),
      'add-node',
      { parentId: 'b', slot: 'side', node: { id: 'n' } },
      CATALOG
    )
    expect(filled.page.root.children?.[1].slots?.side).toEqual({ id: 'n' })
  })

  it('removes nodes and slotted nodes, never the root', () => {
    /** Slotted node removed; the other slot stays. */
    const removed = applyPageNodeCommand(page(), 'remove-node', { nodeId: 'h' })
    expect(removed.page.root.children?.[0].slots).toEqual({ footer: { part: 'text' } })
    expect(messageOf(() => applyPageNodeCommand(page(), 'remove-node', { nodeId: 'root' }))).toBe(
      'edit command "remove-node": cannot remove page root node'
    )
    expect(codeOf(() => applyPageNodeCommand(page(), 'remove-node', { nodeId: 'zz' }))).toBe(
      HostErrorCode.EDIT_TARGET_NOT_FOUND
    )
  })

  it('reorders by delta or index and reparents, refusing invalid targets', () => {
    /** `b` moved one step back. */
    const back = applyPageNodeCommand(page(), 'move-node', { nodeId: 'b', delta: -1 })
    expect(childIds(back.page.root)).toEqual(['b', 'a'])
    /** `a` moved to index 5 (clamped to the end). */
    const indexed = applyPageNodeCommand(page(), 'move-node', { nodeId: 'a', index: 5 })
    expect(childIds(indexed.page.root)).toEqual(['b', 'a'])
    /** `a1` reparented under `b`. */
    const moved = applyPageNodeCommand(page(), 'move-node', { nodeId: 'a1', parentId: 'b' })
    expect(childIds(moved.page.root.children?.[1])).toEqual(['a1'])
    expect(codeOf(() => applyPageNodeCommand(page(), 'move-node', { nodeId: 'zz' }))).toBe(
      HostErrorCode.EDIT_TARGET_NOT_FOUND
    )
    expect(messageOf(() => applyPageNodeCommand(page(), 'move-node', { nodeId: 'root' }))).toBe(
      'edit command "move-node": cannot move page root node'
    )
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'move-node', { nodeId: 'a', parentId: 'zz' }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
  })
})

describe('wrap-fragment', () => {
  it('wraps a node in a new local fragment with a generated wrapper id', () => {
    /** Wrapped outcome. */
    const wrapped = applyPageNodeCommand(page(), 'wrap-fragment', {
      nodeId: 'b',
      fragmentId: 'panel',
      slotName: 'body',
      containerPart: 'box'
    })
    expect(wrapped.affectedIds).toEqual(['b-frag', 'b'])
    expect(wrapped.page.root.children?.[1]).toEqual({
      id: 'b-frag',
      part: '',
      fragment: 'panel',
      slots: { body: { id: 'b', part: 'box' } }
    })
    expect(wrapped.createdFragment?.definition.root).toEqual({
      id: 'root',
      part: 'box',
      children: [{ id: 'slot-body', part: '', slot: 'body' }]
    })
    /** Wrapping the slotted node into a library fragment creates no definition. */
    const library = applyPageNodeCommand(page(), 'wrap-fragment', {
      nodeId: 'h',
      fragmentId: 'lib:card',
      wrapperId: 'a1'
    })
    expect(library.affectedIds).toEqual(['a1-2', 'h'])
    expect(library.createdFragment).toBeUndefined()
    expect(library.page.root.children?.[0].slots?.header).toMatchObject({
      id: 'a1-2',
      slots: { content: { id: 'h' } }
    })
    /** Wrapping the root replaces it. */
    const root = applyPageNodeCommand(page(), 'wrap-fragment', {
      nodeId: 'root',
      fragmentId: 'shell',
      createFragment: false
    })
    expect(root.page.root.id).toBe('root-frag')
    expect(root.createdFragment).toBeUndefined()
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'wrap-fragment', { nodeId: 'zz', fragmentId: 'f' }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
  })

  it('extracts one node or several siblings into a titled fragment', () => {
    /** Title payload shared by the extracts. */
    const title = { zh: '面板', en: 'Panel' }
    /** Single-node extract. */
    const single = applyPageNodeCommand(page(), 'wrap-fragment', {
      mode: 'extract',
      fragmentId: 'one',
      title,
      nodeId: 'a1'
    })
    expect(single.page.root.children?.[0].children?.[0]).toEqual({
      id: 'a1',
      part: '',
      fragment: 'one'
    })
    expect(single.createdFragment?.definition).toMatchObject({ title, root: { id: 'a1' } })
    /** Multi-node extract with a custom container. */
    const multi = applyPageNodeCommand(page(), 'wrap-fragment', {
      mode: 'extract',
      fragmentId: 'two',
      title,
      nodeIds: ['b', 'a', 'b'],
      containerPart: 'box'
    })
    expect(multi.page.root.children).toEqual([{ id: 'a', part: '', fragment: 'two' }])
    expect(multi.createdFragment?.definition.root).toMatchObject({
      id: 'root',
      part: 'box',
      children: [{ id: 'a' }, { id: 'b' }]
    })
    /** Default container part. */
    const stacked = applyPageNodeCommand(page(), 'wrap-fragment', {
      mode: 'extract',
      fragmentId: 'three',
      title,
      nodeIds: ['a', 'b']
    })
    expect((stacked.createdFragment?.definition.root as IPageNode | undefined)?.part).toBe(
      'shadcn:stack'
    )
  })

  it('refuses extracts without a title, ids, or a shared parent', () => {
    /** Valid title. */
    const title = { zh: '面板', en: 'Panel' }
    expect(extractError({ title: { zh: '面板' }, nodeId: 'a' })).toBe(
      'edit command "wrap-fragment": extract needs a title { zh, en }'
    )
    expect(extractError({ title: null, nodeId: 'a' })).toContain('extract needs a title')
    expect(extractError({ title, nodeIds: [1, ''] })).toBe(
      'edit command "wrap-fragment": extract needs "nodeIds" or "nodeId"'
    )
    expect(extractError({ title, nodeId: 'zz' })).toBe('edit target node "zz" not found')
    expect(extractError({ title, nodeIds: ['a', 'zz'] })).toBe('edit target node "zz" not found')
    expect(extractError({ title, nodeIds: ['a', 'a1'] })).toBe(
      'edit command "wrap-fragment": extracting several nodes needs children of one parent'
    )
    expect(extractError({ title, nodeIds: ['root', 'a'] })).toContain('children of one parent')
    expect(extractError({ title, nodeIds: ['h', 'a1'] })).toContain('children of one parent')
  })
})

describe('set-prop and set-layer', () => {
  it('sets, deletes and merges props and returns the previous value', () => {
    /** Single prop replaced. */
    const set = applyPageNodeCommand(page(), 'set-prop', {
      nodeId: 'a1',
      name: 'text',
      value: 'bye'
    })
    expect(set.previousValue).toBe('hi')
    expect(set.page.root.children?.[0].children?.[0].props).toEqual({ text: 'bye' })
    /** Last prop deleted, which drops the props map. */
    const deleted = applyPageNodeCommand(page(), 'set-prop', {
      nodeId: 'a1',
      name: 'text',
      delete: true
    })
    expect(deleted.page.root.children?.[0].children?.[0]).not.toHaveProperty('props')
    /** Props merged; an undefined value removes the key. */
    const merged = applyPageNodeCommand(page(), 'set-prop', {
      nodeId: 'a1',
      props: { size: 2, text: undefined }
    })
    expect(merged.page.root.children?.[0].children?.[0].props).toEqual({ size: 2 })
    expect(merged).not.toHaveProperty('previousValue')
    /** New prop on a node without props records `null` as previous value. */
    const fresh = applyPageNodeCommand(page(), 'set-prop', { nodeId: 'b', name: 'x', value: 1 })
    expect(fresh.previousValue).toBeNull()
    expect(
      messageOf(() => applyPageNodeCommand(page(), 'set-prop', { nodeId: 'b', props: [1] }))
    ).toBe('edit command "set-prop": requires "name" or a "props" object')
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'set-prop', { nodeId: 'zz', name: 'x' }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
  })

  it('sets and clears layers with per-layer normalization', () => {
    expect(withLayer('className', '  p-4  ')?.className).toBe('p-4')
    expect(withLayer('className', '   ')).not.toHaveProperty('className')
    expect(withLayer('stores', [])).not.toHaveProperty('stores')
    expect(withLayer('style', {})).not.toHaveProperty('style')
    expect(withLayer('motion', { enter: 'fade' })?.motion).toEqual({ enter: 'fade' })
    expect(withLayer('context', 'theme')?.context).toBe('theme')
    expect(withLayer('motion', null)).not.toHaveProperty('motion')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'set-layer', { nodeId: 'b', layer: 'className', value: 3 })
      )
    ).toBe('edit command "set-layer": className value must be a string')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'set-layer', { nodeId: 'b', layer: 'context', value: {} })
      )
    ).toBe('edit command "set-layer": context value must be a context unit id')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'set-layer', { nodeId: 'b', layer: 'colour', value: 1 })
      )
    ).toBe('edit command "set-layer": unsupported layer "colour"')
    expect(
      codeOf(() => applyPageNodeCommand(page(), 'set-layer', { nodeId: 'zz', layer: 'motion' }))
    ).toBe(HostErrorCode.EDIT_TARGET_NOT_FOUND)
  })
})

describe('batch-nodes', () => {
  it('applies remove, move, set-prop and per-node set-layer across ids', () => {
    /** Batch removal with duplicates and junk ids. */
    const removed = applyPageNodeCommand(page(), 'batch-nodes', {
      action: 'remove',
      nodeIds: ['a1', 'a1', '', 7, 'b']
    })
    expect(removed.affectedIds).toEqual(['a1', 'b'])
    expect(childIds(removed.page.root)).toEqual(['a'])
    /** Batch move into `b`. */
    const moved = applyPageNodeCommand(page(), 'batch-nodes', {
      action: 'move',
      nodeIds: ['a1'],
      parentId: 'b'
    })
    expect(childIds(moved.page.root.children?.[1])).toEqual(['a1'])
    /** Batch prop set with previous values. */
    const props = applyPageNodeCommand(page(), 'batch-nodes', {
      action: 'set-prop',
      nodeIds: ['a1', 'b'],
      name: 'text',
      value: 'x'
    })
    expect(props.previousValues).toEqual({ a1: 'hi', b: null })
    /** Per-node layer values. */
    const layers = applyPageNodeCommand(page(), 'batch-nodes', {
      action: 'set-layer',
      layer: 'className',
      values: { a: 'p-1', b: 'p-2' }
    })
    expect(layers.page.root.children?.map((c) => c.className)).toEqual(['p-1', 'p-2'])
    expect(layers.previousValues).toEqual({ a: null, b: null })
    /** One layer value for every node; nothing replaced is still recorded as null. */
    const shared = applyPageNodeCommand(page(), 'batch-nodes', {
      action: 'set-layer',
      layer: 'motion',
      nodeIds: ['a'],
      value: { enter: 'fade' }
    })
    expect(shared.previousValues).toEqual({ a: null })
  })

  it('refuses empty selections and unknown actions', () => {
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'batch-nodes', { action: 'remove', nodeIds: [] })
      )
    ).toBe('edit command "batch-nodes": requires a non-empty "nodeIds" array')
    expect(
      messageOf(() =>
        applyPageNodeCommand(page(), 'batch-nodes', { action: 'paint', nodeIds: ['a'] })
      )
    ).toBe('edit command "batch-nodes": unsupported batch action "paint"')
    expect(messageOf(() => applyPageNodeCommand(page(), 'paint-node', {}))).toBe(
      'edit command "paint-node": unknown page node command'
    )
  })
})
