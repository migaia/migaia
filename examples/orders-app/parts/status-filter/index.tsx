import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Shadcn Select of order statuses. */
export default definePart({
  component: 'StatusFilter',
  props: { value: 'string', label: 'string' },
  events: ['change']
})

/** Fixed status list. */
const STATUSES = ['all', 'new', 'paid', 'shipped']

/** Labelled select; `onChange` is wired by metadata. */
export function StatusFilter(
  props: { value?: string; label?: string; onChange?: (status: string) => void } & IRootProps
) {
  return (
    <div className="flex flex-col gap-1.5" style={props.style}>
      <Label>{props.label ?? 'Status'}</Label>
      <Select name="status" value={props.value} onValueChange={(v) => props.onChange?.(v)}>
        <SelectTrigger {...props.attrs} className="w-40" data-testid="status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATUSES.map((s) => (
            <SelectItem key={s} value={s}>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
