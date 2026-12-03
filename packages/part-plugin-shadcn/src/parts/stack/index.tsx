/**
 * Shared flex layout container part (`shadcn:stack`) for rows, columns, toolbars, and grouped
 * lists.
 */
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { cn } from '../../lib/utils.ts'

/** Allowed stack flex directions. */
type IStackDirection = 'row' | 'column'

/** Allowed stack cross-axis alignment values. */
type IStackAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline'

/** Allowed stack main-axis justification values. */
type IStackJustify = 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'

/** Props accepted by `ShadcnStack`. */
type IShadcnStackProps = {
  readonly direction?: IStackDirection
  readonly gap?: string | number
  readonly align?: IStackAlign
  readonly justify?: IStackJustify
  readonly wrap?: boolean
  readonly padding?: string | number
  readonly testId?: string
  readonly onPointerMove?: (detail: {
    readonly pointerX: number
    readonly pointerY: number
  }) => void
  readonly children?: ReactNode
} & IRootProps

/** Tailwind classes for stack gap scale keys. */
const GAP_CLASSES: Readonly<Record<string, string>> = {
  '0': 'gap-0',
  '1': 'gap-1',
  '1.5': 'gap-1.5',
  '2': 'gap-2',
  '3': 'gap-3',
  '4': 'gap-4',
  '6': 'gap-6',
  '8': 'gap-8'
}

/** Tailwind classes for stack cross-axis alignment. */
const ALIGN_CLASSES: Readonly<Record<IStackAlign, string>> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
  baseline: 'items-baseline'
}

/** Tailwind classes for stack main-axis justification. */
const JUSTIFY_CLASSES: Readonly<Record<IStackJustify, string>> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  between: 'justify-between',
  around: 'justify-around',
  evenly: 'justify-evenly'
}

/** Tailwind classes for stack padding scale keys. */
const PADDING_CLASSES: Readonly<Record<string, string>> = {
  '0': 'p-0',
  '1': 'p-1',
  '2': 'p-2',
  '3': 'p-3',
  '4': 'p-4',
  '6': 'p-6'
}

/**
 * Computes merged inline style when custom `gap` or `padding` values fall outside the Tailwind
 * scale map.
 */
function buildStackStyle(
  base: CSSProperties | undefined,
  gapKey: string | undefined,
  paddingKey: string | undefined
): CSSProperties | undefined {
  /** Whether gap needs an inline CSS fallback. */
  const customGap = gapKey !== undefined && !(gapKey in GAP_CLASSES)
  /** Whether padding needs an inline CSS fallback. */
  const customPadding = paddingKey !== undefined && !(paddingKey in PADDING_CLASSES)
  if (!customGap && !customPadding) return base
  return {
    ...base,
    ...(customGap ? { gap: gapKey } : undefined),
    ...(customPadding ? { padding: paddingKey } : undefined)
  }
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnStack',
  marker: 'attrs',
  container: true,
  props: {
    direction: { type: 'string', options: ['row', 'column'] },
    gap: { type: 'string', options: ['0', '1', '1.5', '2', '3', '4', '6', '8'] },
    align: { type: 'string', options: ['start', 'center', 'end', 'stretch', 'baseline'] },
    justify: { type: 'string', options: ['start', 'center', 'end', 'between', 'around', 'evenly'] },
    wrap: 'boolean',
    padding: { type: 'string', options: ['0', '1', '2', '3', '4', '6'] },
    className: 'string',
    testId: 'string'
  },
  events: ['pointerMove'],
  eventPayloads: {
    pointerMove: { type: 'shape', fields: { pointerX: 'number', pointerY: 'number' } }
  },
  editor: {
    category: 'layout',
    title: { zh: '堆叠布局', en: 'Stack' },
    label: 'Stack',
    description: {
      zh: '按水平或垂直方向排列子元素的弹性容器',
      en: 'Flexbox row or column container with gap, alignment, and wrap options.'
    },
    examples: [
      { direction: 'row', gap: '2', align: 'center' },
      { justify: 'start', wrap: true, padding: '0', className: 'w-full', testId: 'shadcn-stack' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared flex stack container arranging child nodes in a row or column. */
export function ShadcnStack(props: IShadcnStackProps) {
  /** Normalized direction defaulting to vertical column flow. */
  const direction = props.direction ?? 'column'
  /** Normalized gap key defaulting to spacing scale `2`. */
  const gapKey = props.gap !== undefined ? String(props.gap) : '2'
  /** Normalized padding key when supplied. */
  const paddingKey = props.padding !== undefined ? String(props.padding) : undefined
  /** Resolved alignment defaulting to center for rows and stretch for columns. */
  const alignClass = ALIGN_CLASSES[props.align ?? (direction === 'row' ? 'center' : 'stretch')]
  /** Optional justification class. */
  const justifyClass = props.justify ? JUSTIFY_CLASSES[props.justify] : ''
  /** Resolved gap Tailwind class when in the static map. */
  const gapClass = GAP_CLASSES[gapKey] ?? ''
  /** Resolved padding Tailwind class when in the static map. */
  const paddingClass = paddingKey !== undefined ? (PADDING_CLASSES[paddingKey] ?? '') : ''
  /** Optional wrap utility class. */
  const wrapClass = props.wrap ? 'flex-wrap' : ''
  /** Direction utility class. */
  const dirClass = direction === 'row' ? 'flex-row' : 'flex-col'
  /** Inline style merging any non-scale gap or padding values. */
  const mergedStyle = buildStackStyle(props.style, gapKey, paddingKey)
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  /** Optional pointer tracking handler emitting normalized `[-1, 1]` coordinates. */
  const handlePointerMove =
    props.onPointerMove !== undefined
      ? (ev: PointerEvent<HTMLDivElement>) => {
          const rect = ev.currentTarget.getBoundingClientRect()
          const w = Math.max(1, rect.width)
          const h = Math.max(1, rect.height)
          props.onPointerMove?.({
            pointerX: ((ev.clientX - rect.left) / w) * 2 - 1,
            pointerY: ((ev.clientY - rect.top) / h) * 2 - 1
          })
        }
      : undefined

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      style={mergedStyle}
      onPointerMove={handlePointerMove}
      className={cn(
        'flex min-w-0',
        dirClass,
        alignClass,
        justifyClass,
        gapClass,
        paddingClass,
        wrapClass,
        props.className
      )}
    >
      {props.children}
    </div>
  )
}
