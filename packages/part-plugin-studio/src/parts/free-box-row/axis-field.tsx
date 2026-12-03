/** Single numeric axis input cell (`x`, `y`, `w`, or `h`) for `StudioFreeBoxRow`. */
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import type { FREE_AXES } from '../../studio-helpers/tree.ts'
import type { INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `AxisField`. */
type IAxisFieldProps = {
  readonly axis: (typeof FREE_AXES)[number]
  readonly value: string | number
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
}

/** Renders one labeled numeric axis field emitting `style` patches. */
export function AxisField(props: IAxisFieldProps) {
  const readOnly = Boolean(props.readOnly)
  return (
    <label className="flex flex-col gap-0.5">
      <span className="font-mono text-[10px] text-muted-foreground">{props.axis}</span>
      <Input
        type="number"
        disabled={readOnly}
        readOnly={readOnly}
        value={props.value}
        onChange={(e) => {
          if (readOnly) return
          props.onPatch?.({
            op: 'style',
            name: props.axis,
            value: e.target.value === '' ? undefined : Number(e.target.value)
          })
        }}
        className="h-7 px-1.5 font-mono text-[11px]"
      />
    </label>
  )
}
