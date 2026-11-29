import { Progress } from '@migaia/part-plugin-shadcn/ui/progress'
import { definePart, type ICellRenderProps } from '@migaia/part-host'

/** Custom DataTable cell rendering a currency amount alongside a progress bar scaled to `max`. */
export default definePart({
  component: 'AmountCell',
  role: 'cell',
  props: { max: 'number' }
})

/** Renders the formatted amount and its share of `cellProps.max`. */
export function AmountCell(props: ICellRenderProps<{ readonly max?: number }>) {
  const amount = Number(props.value ?? 0)
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 100
  const percent = Math.max(0, Math.min(100, (amount / max) * 100))
  return (
    <div className="ml-auto flex w-28 flex-col items-end gap-1">
      <span className="font-medium tabular-nums">
        {props.currency ?? ''}
        {Number.isFinite(amount) ? amount : String(props.value ?? '')}
      </span>
      <Progress value={percent} className="h-1.5 w-full" />
    </div>
  )
}
