/**
 * Reusable e-commerce price display library part (`PriceTag`). Formats primary amount with
 * currency, optional struck-through compare-at price, and promo badge; an absent compare-at price
 * or promo leaves its element empty, and empty elements are hidden.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `PriceTag`. */
type IPriceTagProps = {
  readonly amount?: number
  readonly currency?: string
  readonly compareAt?: number
  readonly promo?: string
  readonly testId?: string
} & IRootProps

/** Currency symbols mapped by ISO 4217 code (compile-time constant lookup). */
const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥'
}

/** Formats a numeric monetary amount with a currency symbol or code prefix. */
function formatMoney(amount: number, currency: string): string {
  /** Normalized uppercase currency code. */
  const code = currency.toUpperCase()
  /** Resolved currency symbol falling back to `<CODE> `. */
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `
  /** Fixed decimal precision (0 for JPY, 2 otherwise). */
  const decimals = code === 'JPY' ? 0 : 2
  return `${symbol}${amount.toFixed(decimals)}`
}

export default definePart({
  escape: { reason: 'one formatted price element of the commerce kit', kind: 'primitive' },
  component: 'PriceTag',
  props: {
    amount: 'number',
    currency: { type: 'string', options: ['USD', 'EUR', 'GBP', 'JPY', 'CNY'] },
    compareAt: 'number',
    promo: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'commerce',
    title: { zh: '价格标签', en: 'Price Tag' },
    label: 'Price Tag',
    description: {
      zh: '展示格式化售价、原价划线及促销徽章',
      en: 'Displays formatted price with optional compare-at strike-through and promo badge.'
    },
    examples: [
      {
        amount: 249.99,
        currency: 'USD',
        compareAt: 299.99,
        promo: { zh: '立省 17%', en: 'SAVE 17%' },
        testId: 'ui-lib-price-tag'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} as unknown as Parameters<typeof definePart>[0])

/** Formats a product price with optional original compare-at strike-through and promotional badge. */
export function PriceTag(props: IPriceTagProps) {
  /** Safe numeric sale price defaulting to 0. */
  const amount =
    typeof props.amount === 'number' && Number.isFinite(props.amount) ? props.amount : 0
  /** Active currency code defaulting to USD. */
  const currency = props.currency && props.currency.length > 0 ? props.currency : 'USD'
  /** True when a higher compare-at price should be displayed struck through. */
  const showCompare =
    typeof props.compareAt === 'number' &&
    Number.isFinite(props.compareAt) &&
    props.compareAt > amount
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`inline-flex items-baseline gap-2 ${props.className ?? ''}`}
    >
      <span className="text-base font-semibold tabular-nums text-foreground">
        {formatMoney(amount, currency)}
      </span>
      <span className="text-xs tabular-nums text-muted-foreground line-through empty:hidden">
        {showCompare ? formatMoney(props.compareAt as number, currency) : ''}
      </span>
      <Badge variant="destructive" className="h-4 px-1.5 text-[10px] font-semibold empty:hidden">
        {props.promo ?? ''}
      </Badge>
    </div>
  )
}
