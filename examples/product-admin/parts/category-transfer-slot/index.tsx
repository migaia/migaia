import { useCallback, type MouseEvent } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ICategoryProductOption } from '../../stores/categories-view.ts'

/** Props accepted by `CategoryTransferSlot`. */
type ICategoryTransferSlotProps = {
  readonly mode?: 'available' | 'linked'
  readonly availableProducts?: readonly ICategoryProductOption[]
  readonly linkedProductIds?: readonly string[]
  readonly testId?: string
  readonly onToggleLink?: (detail: {
    readonly op: 'toggleProductLink'
    readonly productId: string
  }) => void
} & IRootProps

export default definePart({
  component: 'CategoryTransferSlot',
  props: {
    mode: { type: 'string', options: ['available', 'linked'] },
    availableProducts: 'array',
    linkedProductIds: 'array',
    testId: 'string'
  },
  events: ['toggleLink'],
  eventPayloads: {
    toggleLink: { type: 'shape', fields: { op: 'string', productId: 'string' } }
  }
})

/**
 * Transfer-list slot part rendering either available or linked products with one-click category
 * assignment.
 */
export function CategoryTransferSlot(props: ICategoryTransferSlotProps) {
  /** Link toggle handler from the owning page node. */
  const onToggleLink = props.onToggleLink
  /** Toggles the product named by the clicked button's `data-product-id`. */
  const toggleLink = useCallback(
    (event: MouseEvent<HTMLButtonElement>) =>
      onToggleLink?.({
        op: 'toggleProductLink',
        productId: event.currentTarget.dataset.productId ?? ''
      }),
    [onToggleLink]
  )
  const mode = props.mode === 'linked' ? 'linked' : 'available'
  const products = Array.isArray(props.availableProducts) ? props.availableProducts : []
  const linkedSet = new Set(Array.isArray(props.linkedProductIds) ? props.linkedProductIds : [])
  const filtered = products.filter((p) =>
    mode === 'linked' ? linkedSet.has(p.id) : !linkedSet.has(p.id)
  )

  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId ?? `transfer-slot-${mode}`}
      style={props.style}
      className={`space-y-1.5 p-2 ${props.className ?? ''}`}
    >
      {filtered.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground">
          {mode === 'linked' ? 'No linked products yet.' : 'All catalog products linked.'}
        </p>
      ) : (
        filtered.map((item) => (
          <div
            key={item.id}
            data-testid={`transfer-item-${mode}-${item.id}`}
            className="flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-xs"
          >
            <div className="min-w-0 truncate">
              <span className="font-mono text-[10px] text-muted-foreground">{item.id}</span>{' '}
              <span>{item.name}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid={`transfer-toggle-${item.id}`}
              className="h-6 px-2 text-[11px]"
              data-product-id={item.id}
              onClick={toggleLink}
            >
              {mode === 'linked' ? 'Remove' : 'Link'}
            </Button>
          </div>
        ))
      )}
    </div>
  )
}
