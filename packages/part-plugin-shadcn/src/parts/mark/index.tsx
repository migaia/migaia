/**
 * Shadcn mark part (`shadcn:mark`): the Tianshu brand mark, a pivot point with its orbit and one
 * pointer. A brand row places it beside the product name, which carries the readable label, so
 * the mark is hidden from assistive technology.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnMark`. */
type IShadcnMarkProps = {
  readonly size?: number
  readonly testId?: string
} & IRootProps

/** Edge length of the mark in pixels when metadata gives no size. */
const DEFAULT_MARK_SIZE = 20

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnMark',
  props: { size: 'number', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '品牌标记', en: 'Mark' },
    label: 'Mark',
    description: {
      zh: '天枢品牌标记，放在产品名称旁边',
      en: 'Tianshu brand mark placed beside the product name.'
    },
    examples: [{ size: 20, className: 'shrink-0', testId: 'shadcn-mark' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Square svg of edge `size` drawing the pivot, its orbit and the accent pointer. */
export function ShadcnMark(props: IShadcnMarkProps) {
  /** Edge length in pixels. */
  const size = props.size ?? DEFAULT_MARK_SIZE
  return (
    <svg
      data-slot="mark"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <circle cx="10" cy="10" r="2.6" fill="var(--accent)" />
      <circle cx="10" cy="10" r="6.5" fill="none" stroke="var(--line)" strokeWidth="1" />
      <line x1="10" y1="10" x2="16.5" y2="4" stroke="var(--accent)" strokeWidth="1.2" />
      <circle cx="16.5" cy="4" r="1.4" fill="var(--text-2)" />
    </svg>
  )
}
