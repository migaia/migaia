/** Shared shadcn Spinner part (`shadcn:spinner`) rendering an accessible loading indicator. */
import { Loader2 } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed spinner size presets. */
type ISpinnerSize = 'sm' | 'default' | 'lg'

/** Props accepted by `ShadcnSpinner`. */
type IShadcnSpinnerProps = {
  readonly size?: ISpinnerSize
  readonly label?: string
  readonly testId?: string
} & IRootProps

/** Icon dimension classes keyed by size preset. */
const SIZE_CLASSES: Readonly<Record<ISpinnerSize, string>> = {
  sm: 'size-3.5',
  default: 'size-4',
  lg: 'size-6'
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSpinner',
  marker: 'attrs',
  props: {
    size: { type: 'string', options: ['sm', 'default', 'lg'] },
    label: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'feedback',
    title: { zh: '加载指示器', en: 'Spinner' },
    label: 'Spinner',
    description: {
      zh: '表示加载中状态的旋转指示器',
      en: 'Animated circular loading spinner with status semantics and optional label.'
    },
    examples: [
      { testId: 'shadcn-spinner', size: 'default', label: { zh: '加载中…', en: 'Loading...' } }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn loading spinner with `role="status"` accessibility semantics. */
export function ShadcnSpinner(props: IShadcnSpinnerProps) {
  /** Resolved icon size class. */
  const iconClass = SIZE_CLASSES[props.size ?? 'default'] ?? SIZE_CLASSES.default
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <span
      role="status"
      aria-live="polite"
      data-slot="spinner"
      className={`inline-flex items-center gap-1.5 text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      <Loader2 className={`animate-spin ${iconClass}`} aria-hidden="true" />
      {props.label ? (
        <span className="text-xs">{props.label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  )
}
