import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IBulkTrayState } from '../stores/bulk-tray.ts'

/** Action detail accepted by the product effects. */
type IProductActionDetail = {
  readonly op?: string
  readonly engine?: 'rhf' | 'builtin'
  readonly id?: string
  readonly action?: string
  readonly payload?: Readonly<Record<string, unknown>>
}

/** Returns a copy of `selected` with `id` toggled; one O(n) copy per click. */
function toggleSelected(
  selected: Readonly<Record<string, true>>,
  id: string
): Readonly<Record<string, true>> {
  /** Next selection record. */
  const next: Record<string, true> = { ...selected }
  if (next[id] === true) delete next[id]
  else next[id] = true
  return next
}

/** Selects products into the bulk tray, clears it, and applies a bulk action to the selection. */
export async function runProductTrayAction(
  ctx: IProjectEffectContext<'product-tray-actions'>
): Promise<unknown> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IProductActionDetail
  const op = typeof detail.op === 'string' ? detail.op : 'toggleSelect'
  const tray = ctx.stores['bulk-tray'].get() as IBulkTrayState

  if (op === 'toggleSelect' && typeof detail.id === 'string') {
    const selected = toggleSelected(tray.selected, detail.id)
    /** Selected product count after the toggle. */
    const count = tray.count + (selected[detail.id] === true ? 1 : -1)
    ctx.stores['bulk-tray'].set({ ...tray, selected, count })
    return { ok: true, count }
  }

  if (op === 'clearSelection') {
    ctx.stores['bulk-tray'].set({ ...tray, selected: {}, count: 0, lastBulkAction: 'cleared' })
    return { ok: true }
  }

  if (op === 'bulkAction') {
    const actionName = typeof detail.action === 'string' ? detail.action : 'promote'
    const summary = `${actionName} applied to ${tray.count} products`
    ctx.stores['bulk-tray'].set({ selected: {}, count: 0, lastBulkAction: summary })
    return { ok: true, summary }
  }

  return { ok: true, op }
}

/** Bulk tray effect: product selection and bulk actions over it. */
export default defineEffect({
  run: 'runProductTrayAction',
  input: 'product-action-input',
  result: 'action-result',
  reads: ['bulk-tray'],
  writes: ['bulk-tray']
})
