/** Shared shadcn Slider part (`shadcn:slider`) backed by Radix Slider. */
import * as SliderPrimitive from '@radix-ui/react-slider'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSlider`. */
type IShadcnSliderProps = {
  readonly value?: number
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly disabled?: boolean
  readonly label?: string
  readonly testId?: string
  readonly onChange?: (value: number) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Slider', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnSlider',
  props: {
    value: 'number',
    min: 'number',
    max: 'number',
    step: 'number',
    disabled: 'boolean',
    label: 'string',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'form',
    title: { zh: '滑块', en: 'Slider' },
    label: 'Slider',
    description: {
      zh: '通过拖动滑块选择数值的控件',
      en: 'Accessible numeric range slider backed by Radix Slider.'
    },
    examples: [
      { value: 50, min: 0, max: 100, step: 5, label: { zh: '音量', en: 'Volume' } },
      { disabled: true, testId: 'shadcn-slider' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Slider emitting numeric values on `change`. */
export function ShadcnSlider(props: IShadcnSliderProps) {
  /** Lower slider bound defaulting to 0. */
  const min = props.min ?? 0
  /** Upper slider bound defaulting to 100. */
  const max = props.max ?? 100
  /** Current slider value clamped to `[min, max]`. */
  const current = Math.max(min, Math.min(max, props.value ?? min))
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      data-slot="slider-wrapper"
      className={`flex w-full flex-col gap-1.5 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.label ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{props.label}</span>
          <span className="font-mono tabular-nums">{current}</span>
        </div>
      ) : null}
      <SliderPrimitive.Root
        data-slot="slider"
        value={[current]}
        min={min}
        max={max}
        step={props.step ?? 1}
        disabled={props.disabled}
        onValueChange={(vals) => {
          if (vals.length > 0) props.onChange?.(vals[0])
        }}
        className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50"
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={props.label ?? 'Slider'}
          className="block size-4 rounded-full border border-primary bg-background shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </SliderPrimitive.Root>
    </div>
  )
}
