import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IAdminUiState } from '../stores/admin-ui.ts'
import type { IDialogState } from '../stores/dialog-state.ts'
import type { IProductsFilterState } from '../stores/products-filter.ts'

/** Action detail accepted by the product effects. */
type IProductActionDetail = {
  readonly op?: string
  readonly engine?: 'rhf' | 'builtin'
  readonly id?: string
  readonly action?: string
  readonly payload?: Readonly<Record<string, unknown>>
}

/** Opens and closes the new-product dialog and creates the product it submits. */
export async function runProductDialogAction(
  ctx: IProjectEffectContext<'product-dialog-actions'>
): Promise<unknown> {
  /** Action detail, or an empty object when the press carried none. */
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IProductActionDetail
  /** Requested operation; a bare press opens the dialog. */
  const op = typeof detail.op === 'string' ? detail.op : 'openDialog'
  /** Product list filters, which mirror the dialog state. */
  const filters = ctx.stores['products-filter'].get() as IProductsFilterState
  /** New-product dialog state before this action. */
  const dlg = ctx.stores['dialog-state'].get() as IDialogState
  /** Shared admin state that shows the last created product. */
  const ui = ctx.stores['admin-ui'].get() as IAdminUiState

  if (op === 'openDialog') {
    /** Form engine of the dialog; any value other than `builtin` selects the form library. */
    const engine: 'rhf' | 'builtin' = detail.engine === 'builtin' ? 'builtin' : 'rhf'
    ctx.stores['dialog-state'].set({ ...dlg, open: true, engine })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: true, dialogEngine: engine })
    return { ok: true, engine }
  }

  if (op === 'closeDialog') {
    ctx.stores['dialog-state'].set({ ...dlg, open: false })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: false })
    return { ok: true }
  }

  if (op === 'createProduct') {
    /** Submitted product fields. */
    const payload = detail.payload ?? {}
    /** Product the server created. */
    const created = (await ctx.resources['products-api'].create(payload)) as {
      readonly id?: string
      readonly sku?: string
      readonly name?: string
    }
    /** Name and SKU of the created product, shown after the dialog closes. */
    const label = `${created?.name ?? String(payload.name ?? 'Product')} (${created?.sku ?? String(payload.sku ?? '')})`
    ctx.stores['dialog-state'].set({ ...dlg, open: false, lastSubmitted: label })
    ctx.stores['products-filter'].set({ ...filters, dialogOpen: false })
    ctx.stores['admin-ui'].set({ ...ui, newProductResult: label })
    return created
  }

  return { ok: true, op }
}

/** New-product dialog effect: engine choice, open and close, and product creation. */
export default defineEffect({
  run: 'runProductDialogAction',
  input: 'product-action-input',
  result: 'action-result',
  reads: ['products-filter', 'dialog-state', 'admin-ui'],
  writes: ['products-filter', 'dialog-state', 'admin-ui'],
  resources: ['products-api']
})
