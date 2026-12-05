/**
 * Reusable e-commerce inventory status pill library part (`StockPill`). Classifies inventory count
 * into `In Stock`, `Low Stock`, or `Out of Stock` with count readout.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StockPill`. */
type IStockPillProps = {
  readonly count?: number
  readonly lowThreshold?: number
  readonly showCount?: boolean
  readonly testId?: string
} & IRootProps

/** Visual status descriptor derived from inventory count. */
type IStockStatus = {
  readonly label: 'In Stock' | 'Low Stock' | 'Out of Stock'
  readonly toneClass: string
  readonly stateKey: 'in-stock' | 'low-stock' | 'out-of-stock'
}

/** Resolves display label and status tone for an inventory count against `lowThreshold`. */
function classifyStock(count: number, lowThreshold: number): IStockStatus {
  if (count <= 0) {
    return {
      label: 'Out of Stock',
      toneClass: 'border-destructive/30 bg-destructive/10 text-destructive',
      stateKey: 'out-of-stock'
    }
  }
  if (count <= lowThreshold) {
    return {
      label: 'Low Stock',
      toneClass: 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
      stateKey: 'low-stock'
    }
  }
  return {
    label: 'In Stock',
    toneClass: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    stateKey: 'in-stock'
  }
}

export default definePart({
  escape: { reason: 'one inventory status element of the commerce kit', kind: 'primitive' },
  component: 'StockPill',
  props: {
    count: 'number',
    lowThreshold: 'number',
    showCount: 'boolean',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'commerce',
    title: { zh: '库存状态徽章', en: 'Stock Pill' },
    label: 'Stock Pill',
    description: {
      zh: '展示有货、低库存或缺货状态及实时库存数量',
      en: 'Shows In Stock, Low Stock, or Out of Stock status pill with live inventory count.'
    },
    examples: [
      { count: 42, lowThreshold: 10, showCount: true, testId: 'ui-lib-stock-pill' },
      { count: 3, lowThreshold: 10, showCount: true },
      { count: 0, lowThreshold: 10, showCount: true }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} as unknown as Parameters<typeof definePart>[0])

/** Inventory pill displaying stock availability tier and optional unit count. */
export function StockPill(props: IStockPillProps) {
  /** Sanitized inventory unit count defaulting to 0. */
  const count =
    typeof props.count === 'number' && Number.isFinite(props.count)
      ? Math.max(0, Math.floor(props.count))
      : 0
  /** Threshold at or below which positive stock renders as Low Stock. */
  const lowThreshold =
    typeof props.lowThreshold === 'number' && props.lowThreshold >= 1 ? props.lowThreshold : 10
  /** Whether to append the numeric unit count to the pill text. */
  const showCount = props.showCount !== false
  /** Derived status label and styling tone. */
  const status = classifyStock(count, lowThreshold)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <Badge
      {...(props.attrs as object)}
      {...testAttr}
      data-stock-state={status.stateKey}
      style={props.style}
      variant="outline"
      className={`gap-1 font-medium tabular-nums ${status.toneClass} ${props.className ?? ''}`}
    >
      <span>{status.label}</span>
      {showCount ? <span className="opacity-80">({count})</span> : null}
    </Badge>
  )
}
