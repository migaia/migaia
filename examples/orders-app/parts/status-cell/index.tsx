import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, type ICellRenderProps } from '@migaia/part-host'

/** Custom DataTable cell rendering an order status as a shadcn Badge with an inline status icon. */
export default definePart({
  component: 'StatusCell',
  escape: {
    reason: 'pairs the status badge with the icon path of each status',
    kind: 'primitive'
  },
  role: 'cell',
  editor: {
    title: { zh: '状态徽章单元格', en: 'Status Cell' },
    description: {
      zh: '带状态图标的订单履约状态徽章单元格',
      en: 'Order fulfillment status badge cell with inline icon'
    },
    category: { zh: '表格单元格', en: 'Table Cells' },
    examples: [{ value: 'paid' }]
  },
  props: {}
})

/** Visual badge variant per known status value. */
const STATUS_VARIANT = {
  new: 'outline',
  paid: 'default',
  shipped: 'secondary'
} as const

/** SVG path geometry per status icon (`14x14`, `viewBox="0 0 24 24"`). */
const STATUS_PATH = {
  new: 'M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  paid: 'M9 12l2 2 4-4M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  shipped:
    'M14 18V6H2v11h2m10 1h2a2 2 0 0 0 2-2v-3.5L15 9h-1v9ZM7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  fallback: 'M12 12h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z'
} as const

/** Renders a status badge paired with a lightweight inline SVG icon. */
export function StatusCell(
  props: ICellRenderProps<{ readonly labels?: Readonly<Record<string, string>> }>
) {
  const key = String(props.value ?? '')
  const variant = STATUS_VARIANT[key as keyof typeof STATUS_VARIANT] ?? 'outline'
  const pathD = STATUS_PATH[key as keyof typeof STATUS_PATH] ?? STATUS_PATH.fallback
  const displayLabel = props.labels?.[key] ?? key
  return (
    <Badge variant={variant} className="gap-1">
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-3.5"
      >
        <path d={pathD} />
      </svg>
      {displayLabel}
    </Badge>
  )
}
