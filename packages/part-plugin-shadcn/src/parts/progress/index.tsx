/**
 * Shared shadcn Progress part (`shadcn:progress`) normalizing `value`/`max` into a 0-100 progress
 * bar.
 */
import { Progress } from '../../ui/progress.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnProgress`. */
type IShadcnProgressProps = {
  readonly value?: number
  readonly max?: number
  readonly label?: string
  readonly testId?: string
} & IRootProps

/** Clamps a raw progress value against `max` into a 0-100 percentage. */
function computePercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  /** Unclamped ratio scaled to percentage. */
  const ratio = (value / max) * 100
  return Math.max(0, Math.min(100, ratio))
}

export default definePart({
  escape: { reason: 'wraps Radix Progress', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnProgress',
  marker: 'attrs',
  props: {
    value: 'number',
    max: 'number',
    label: 'string',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'feedback',
    title: { zh: '进度条', en: 'Progress' },
    label: 'Progress',
    description: {
      zh: '展示任务完成度的线性进度条',
      en: 'Linear completion bar normalized against max; label is its accessible name.'
    },
    examples: [
      {
        testId: 'shadcn-progress',
        value: 65,
        max: 100,
        label: { zh: '上传进度', en: 'Upload' },
        className: 'w-48'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Progress bar supporting arbitrary `value`/`max` bounds and an optional label
 * header.
 */
export function ShadcnProgress(props: IShadcnProgressProps) {
  /** Effective maximum bound, defaulting to 100. */
  const max = props.max !== undefined && props.max > 0 ? props.max : 100
  /** Effective numeric value, defaulting to 0 when unset. */
  const rawValue = typeof props.value === 'number' && Number.isFinite(props.value) ? props.value : 0
  /** Normalized 0-100 percentage passed to the shadcn Progress indicator. */
  const percent = computePercent(rawValue, max)
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <Progress
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
      data-value={rawValue}
      data-max={max}
      value={percent}
      max={100}
      aria-label={props.label}
      aria-valuenow={rawValue}
      aria-valuemax={max}
    />
  )
}
