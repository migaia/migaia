import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { findCategory, replaceCategory } from '../helpers/category-nodes.ts'
import type { ICategoriesViewState, ICategoryNode } from '../stores/categories-view.ts'

/** Action detail accepted by `category-details`. */
type ICategoryDetailsDetail = {
  readonly op?: string
  readonly id?: string
  readonly name?: string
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
 * Saves the category details form (`saveDetails`) and links or unlinks a product of the selected
 * category (`toggleProductLink`).
 */
export async function runCategoryDetails(
  ctx: IProjectEffectContext<'category-details'>
): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as ICategoryDetailsDetail
  const op = typeof detail.op === 'string' ? detail.op : 'saveDetails'
  const state = ctx.stores['categories-view'].get() as ICategoriesViewState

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

/** Category details effect: the attribute and variation form and the linked products. */
export default defineEffect({
  run: 'runCategoryDetails',
  input: 'category-action-input',
  result: 'action-result',
  reads: ['categories-view'],
  writes: ['categories-view'],
  resources: ['categories-api']
})
