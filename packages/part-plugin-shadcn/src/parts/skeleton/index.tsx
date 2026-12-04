/** Shared shadcn Skeleton part (`shadcn:skeleton`) displaying pulsing loading placeholder blocks. */
import { Skeleton } from '../../ui/skeleton.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { ownEntry, testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed skeleton corner rounding presets. */
type ISkeletonRounded = 'default' | 'full' | 'none'

/** Props accepted by `ShadcnSkeleton`. */
type IShadcnSkeletonProps = {
  readonly width?: string
  readonly height?: string
  readonly rounded?: ISkeletonRounded
  readonly lines?: number
  readonly testId?: string
} & IRootProps

/** Corner radius classes keyed by preset. */
const ROUNDED_CLASSES: Readonly<Record<ISkeletonRounded, string>> = {
  default: 'rounded-md',
  full: 'rounded-full',
  none: 'rounded-none'
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSkeleton',
  marker: 'attrs',
  props: {
    width: 'string',
    height: 'string',
    rounded: { type: 'string', options: ['default', 'full', 'none'] },
    lines: 'number',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'feedback',
    title: { zh: '骨架屏', en: 'Skeleton' },
    label: 'Skeleton',
    description: {
      zh: '内容加载时的骨架屏占位块',
      en: 'Animated loading placeholder supporting custom dimensions and multi-line stacks.'
    },
    examples: [
      { height: '20px', lines: 3 },
      { width: '12rem', rounded: 'default', testId: 'shadcn-skeleton' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Skeleton placeholder rendering one or more pulsing bars. */
export function ShadcnSkeleton(props: IShadcnSkeletonProps) {
  /** Corner class for the active preset. */
  const roundedClass = ownEntry(ROUNDED_CLASSES, props.rounded) ?? ROUNDED_CLASSES.default
  /** Bounded line count in `[1, 12]`. */
  const count = Math.max(1, Math.min(12, Math.floor(props.lines ?? 1)))
  /** Inline dimensions merged with root styles. */
  const boxStyle = { width: props.width, height: props.height ?? '1rem', ...props.style }
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  if (count === 1) {
    return (
      <Skeleton
        className={`${roundedClass} ${props.className ?? ''}`}
        style={boxStyle}
        {...(props.attrs as object)}
        {...testAttr}
      />
    )
  }
  /** Multi-line placeholder bars constructed in a flat loop. */
  const bars = []
  for (let i = 0; i < count; i += 1) {
    bars.push(
      <Skeleton
        key={i}
        className={roundedClass}
        style={{
          width: i === count - 1 ? '75%' : (props.width ?? '100%'),
          height: props.height ?? '1rem'
        }}
      />
    )
  }
  return (
    <div
      data-slot="skeleton-group"
      className={`flex flex-col gap-2 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {bars}
    </div>
  )
}
