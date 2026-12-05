/**
 * Shared flex layout container part (`shadcn:stack`) for rows, columns, toolbars, and grouped
 * lists.
 */
import type { PointerEvent, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { ownEntry, type IShadcnPartInput } from '../../helpers.ts'
import { cn } from '../../lib/utils.ts'
import {
  ALIGN_CLASSES,
  buildStackStyle,
  GAP_CLASSES,
  JUSTIFY_CLASSES,
  PADDING_CLASSES,
  STACK_ELEMENTS,
  type IStackAlign,
  type IStackDirection,
  type IStackJustify,
  type IStackElement
} from '../../ui/stack-layout.ts'

/** Props accepted by `ShadcnStack`. */
type IShadcnStackProps = {
  readonly direction?: IStackDirection
  readonly gap?: string | number
  readonly align?: IStackAlign
  readonly justify?: IStackJustify
  readonly wrap?: boolean
  readonly padding?: string | number
  readonly element?: IStackElement
  readonly testId?: string
  readonly onPointerMove?: (detail: {
    readonly pointerX: number
    readonly pointerY: number
  }) => void
  readonly children?: ReactNode
} & IRootProps

/** Reports the pointer through `props.onPointerMove` as coordinates normalized to `[-1, 1]`. */
function reportStackPointer(props: IShadcnStackProps, ev: PointerEvent<HTMLElement>): void {
  /** Stack box the pointer moves over. */
  const rect = ev.currentTarget.getBoundingClientRect()
  props.onPointerMove?.({
    pointerX: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
    pointerY: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1
  })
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
    element: {
      type: 'string',
      options: ['div', 'header', 'nav', 'section', 'footer', 'aside', 'main']
    },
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
      { direction: 'row', gap: '2', align: 'center', element: 'nav' },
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
  const alignClass =
    ownEntry(ALIGN_CLASSES, props.align) ??
    ALIGN_CLASSES[direction === 'row' ? 'center' : 'stretch']
  /** Optional justification class. */
  const justifyClass = ownEntry(JUSTIFY_CLASSES, props.justify) ?? ''
  /** Resolved gap Tailwind class when in the static map. */
  const gapClass = ownEntry(GAP_CLASSES, gapKey) ?? ''
  /** Resolved padding Tailwind class when in the static map. */
  const paddingClass = ownEntry(PADDING_CLASSES, paddingKey) ?? ''
  /** Optional wrap utility class. */
  const wrapClass = props.wrap ? 'flex-wrap' : ''
  /** Direction utility class. */
  const dirClass = direction === 'row' ? 'flex-row' : 'flex-col'
  /** Inline style merging any non-scale gap or padding values. */
  const mergedStyle = buildStackStyle(props.style, gapKey, paddingKey)
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Element rendered: the named landmark, else a plain box. */
  const Element = ownEntry(STACK_ELEMENTS, props.element) ?? 'div'
  /** Pointer handler, attached only when a listener asks for pointer reports. */
  const handlePointerMove =
    props.onPointerMove !== undefined
      ? (ev: PointerEvent<HTMLElement>) => reportStackPointer(props, ev)
      : undefined

  return (
    <Element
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
    </Element>
  )
}
