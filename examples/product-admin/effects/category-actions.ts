import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { ICategoriesViewState, ICategoryNode } from '../stores/categories-view.ts'

/** Action detail accepted by `category-actions`. */
type ICategoryActionDetail = {
  readonly op?: string
  readonly id?: string
  readonly name?: string
  readonly parentId?: string | null
  readonly fromId?: string
  readonly toId?: string
  readonly position?: 'before' | 'after'
  readonly attributes?: readonly string[]
  readonly variations?: readonly string[]
  readonly productId?: string
  /** Comma-separated attribute names from the category form. */
  readonly attributesText?: string
  /** Comma-separated variation axes from the category form. */
  readonly variationsText?: string
}

/**
 * Splits comma-separated form text into trimmed non-empty names; `undefined` when `raw` is not a
 * string.
 */
function parseCommaList(raw: string | undefined): string[] | undefined {
  if (typeof raw !== 'string') return undefined
  /** Trimmed non-empty entries. */
  const out: string[] = []
  for (const part of raw.split(',')) {
    const name = part.trim()
    if (name.length > 0) out.push(name)
  }
  return out
}

/** Finds a category node by `id` in O(n). */
function findCategory(nodes: readonly ICategoryNode[], id: string): ICategoryNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
  }
  return undefined
}

/** Replaces a single category node by `id` in O(n). */
function replaceCategory(
  nodes: readonly ICategoryNode[],
  updated: ICategoryNode
): readonly ICategoryNode[] {
  return nodes.map((n) => (n.id === updated.id ? updated : n))
}

/** Returns the previous (`before`) or next sibling of `id` under the same parent, in O(n). */
function findSibling(
  nodes: readonly ICategoryNode[],
  id: string,
  before: boolean
): ICategoryNode | undefined {
  /** The category being moved. */
  const self = findCategory(nodes, id)
  if (self === undefined) return undefined
  /** Last same-parent node seen before `id`. */
  let previous: ICategoryNode | undefined
  /** True once `id` has been passed. */
  let passed = false
  for (const node of nodes) {
    if (node.parentId !== self.parentId) continue
    if (node.id === id) {
      if (before) return previous
      passed = true
    } else if (passed) return node
    else previous = node
  }
  return undefined
}

/** Toggles a product id inside a category's `productIds` array in O(n). */
function toggleProductId(ids: readonly string[], productId: string): readonly string[] {
  let exists = false
  const next: string[] = []
  for (const id of ids) {
    if (id === productId) exists = true
    else next.push(id)
  }
  if (!exists) next.push(productId)
  return next
}

/**
 * Handles category tree selection, add, rename, patch `move`, detail form save, and transfer-list
 * product linking.
 */
export async function runCategoryAction(
  ctx: IProjectEffectContext<'category-actions'>
): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as ICategoryActionDetail
  const op = typeof detail.op === 'string' ? detail.op : 'select'
  const state = ctx.stores['categories-view'].get() as ICategoriesViewState

  if (op === 'select' && typeof detail.id === 'string') {
    const target = findCategory(state.nodes, detail.id)
    if (target === undefined) return { ok: false }
    ctx.stores['categories-view'].set({
      ...state,
      selectedId: target.id,
      selectedName: target.name,
      attributes: [...target.attributes],
      variations: [...target.variations],
      linkedProductIds: [...target.productIds],
      saveNote: `selected:${target.id}`
    })
    return { ok: true, id: target.id }
  }

  if (op === 'add') {
    const rawName =
      typeof detail.name === 'string' && detail.name.trim().length > 0
        ? detail.name.trim()
        : state.draftName.trim() || 'New Category'
    const slug =
      rawName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'category'
    const id = `cat-${slug}-${state.nodes.length + 1}`
    const created: ICategoryNode = {
      id,
      name: rawName,
      parentId: detail.parentId !== undefined ? detail.parentId : state.selectedId,
      attributes: ['Material'],
      variations: ['Color'],
      productIds: []
    }
    ctx.stores['categories-view'].patch?.([
      { op: 'insert', path: 'nodes', value: created, at: 'end' }
    ])
    const latest = ctx.stores['categories-view'].get() as ICategoriesViewState
    ctx.stores['categories-view'].set({
      ...latest,
      selectedId: created.id,
      selectedName: created.name,
      attributes: [...created.attributes],
      variations: [...created.variations],
      linkedProductIds: [],
      saveNote: `added:${created.name}`
    })
    await ctx.resources['categories-api'].save({ ...created, create: true })
    return { ok: true, id: created.id }
  }

  if (op === 'rename') {
    const targetId =
      typeof detail.id === 'string' && detail.id.length > 0 ? detail.id : state.selectedId
    const nextName =
      typeof detail.name === 'string' && detail.name.trim().length > 0
        ? detail.name.trim()
        : state.draftName.trim() || state.selectedName
    const target = findCategory(state.nodes, targetId)
    if (target === undefined) return { ok: false }
    const updated: ICategoryNode = { ...target, name: nextName }
    ctx.stores['categories-view'].set({
      ...state,
      nodes: replaceCategory(state.nodes, updated),
      selectedName: targetId === state.selectedId ? nextName : state.selectedName,
      saveNote: `renamed:${nextName}`
    })
    await ctx.resources['categories-api'].save(updated)
    return { ok: true, name: nextName }
  }

  if (
    op === 'move' &&
    typeof detail.fromId === 'string' &&
    typeof detail.toId === 'string' &&
    detail.fromId !== detail.toId
  ) {
    ctx.stores['categories-view'].patch?.([
      {
        op: 'move',
        path: 'nodes',
        match: { id: detail.fromId },
        toMatch: { id: detail.toId },
        at: detail.position ?? 'before'
      }
    ])
    ctx.stores['categories-view'].setField?.('saveNote', `moved:${detail.fromId}->${detail.toId}`)
    return { ok: true, fromId: detail.fromId, toId: detail.toId }
  }

  if ((op === 'moveUp' || op === 'moveDown') && typeof detail.id === 'string') {
    /** Sibling the category swaps with, found in one pass over the flat list. */
    const sibling = findSibling(state.nodes, detail.id, op === 'moveUp')
    if (sibling === undefined) return { ok: false, reason: 'edge' }
    ctx.stores['categories-view'].patch?.([
      {
        op: 'move',
        path: 'nodes',
        match: { id: detail.id },
        toMatch: { id: sibling.id },
        at: op === 'moveUp' ? 'before' : 'after'
      }
    ])
    ctx.stores['categories-view'].setField?.('saveNote', `moved:${detail.id}`)
    return { ok: true, sibling: sibling.id }
  }

  if (op === 'saveDetails') {
    const targetId =
      typeof detail.id === 'string' && detail.id.length > 0 ? detail.id : state.selectedId
    const existing = findCategory(state.nodes, targetId)
    const nextName =
      typeof detail.name === 'string' && detail.name.trim().length > 0
        ? detail.name.trim()
        : state.selectedName
    const nextAttrs = Array.isArray(detail.attributes)
      ? [...detail.attributes]
      : (parseCommaList(detail.attributesText) ?? [...state.attributes])
    const nextVars = Array.isArray(detail.variations)
      ? [...detail.variations]
      : (parseCommaList(detail.variationsText) ?? [...state.variations])
    const updated: ICategoryNode = {
      id: targetId,
      name: nextName,
      parentId: existing?.parentId ?? null,
      attributes: nextAttrs,
      variations: nextVars,
      productIds: existing ? [...existing.productIds] : [...state.linkedProductIds]
    }
    const nextNodes =
      existing !== undefined ? replaceCategory(state.nodes, updated) : [...state.nodes, updated]
    ctx.stores['categories-view'].set({
      ...state,
      nodes: nextNodes,
      selectedId: updated.id,
      selectedName: updated.name,
      attributes: nextAttrs,
      variations: nextVars,
      saveNote: `saved:${updated.name}`
    })
    await ctx.resources['categories-api'].save(updated)
    return { ok: true, id: updated.id }
  }

  if (op === 'toggleProductLink' && typeof detail.productId === 'string') {
    const nextLinked = toggleProductId(state.linkedProductIds, detail.productId)
    const target = findCategory(state.nodes, state.selectedId)
    const updatedNode: ICategoryNode | undefined =
      target !== undefined ? { ...target, productIds: nextLinked } : undefined
    ctx.stores['categories-view'].set({
      ...state,
      nodes: updatedNode !== undefined ? replaceCategory(state.nodes, updatedNode) : state.nodes,
      linkedProductIds: nextLinked,
      saveNote: `linked:${nextLinked.length}`
    })
    if (updatedNode !== undefined) {
      await ctx.resources['categories-api'].save(updatedNode)
    }
    return { ok: true, linkedCount: nextLinked.length }
  }

  return { ok: true, op }
}

/** Category hierarchy, attribute/variation editing, patch `move`, and product transfer-list effect. */
export default defineEffect({
  run: 'runCategoryAction',
  input: 'category-action-input',
  result: 'action-result',
  reads: ['categories-view'],
  writes: ['categories-view'],
  resources: ['categories-api']
})
