import { definePart, type IRootProps } from '@migaia/part-host'

/** Select dropdown for filtering orders by fulfillment status. */
export default definePart({
  component: 'StatusFilter',
  editor: {
    title: { zh: '订单状态筛选器', en: 'Status Filter' },
    description: {
      zh: '按订单履约状态（全部 / 新建 / 已支付 / 已发货）筛选列表',
      en: 'Filter orders by fulfillment status'
    },
    category: { zh: '表单输入', en: 'Forms' },
    examples: [{ label: '订单状态', value: 'all' }]
  },
  props: { value: 'string', label: 'string' },
  events: ['change']
})

/** Fixed status list. */
const STATUSES = ['all', 'new', 'paid', 'shipped'] as const

/** Labelled status select; `onChange` is wired by metadata. */
export function StatusFilter(
  props: { value?: string; label?: string; onChange?: (status: string) => void } & IRootProps
) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium" style={props.style}>
      <span>{props.label ?? ''}</span>
      <select
        {...props.attrs}
        name="status"
        data-testid="status"
        value={props.value ?? 'all'}
        onChange={(e) => props.onChange?.(e.target.value)}
        className="h-9 w-40 rounded-md border bg-background px-3 text-sm text-foreground"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  )
}
