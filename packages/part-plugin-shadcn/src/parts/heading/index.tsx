/**
 * Shadcn heading part (`shadcn:heading`): a section heading element, `<h1>` to `<h4>` by `level`.
 * Its size comes from the surrounding styles or `className`, so a page head and a card can share
 * it.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnHeading`. */
type IShadcnHeadingProps = {
  readonly text?: string
  readonly level?: string
  readonly testId?: string
} & IRootProps

/** Heading elements by level; the part declares exactly these four levels. */
const HEADING_TAGS: Readonly<Record<string, 'h1' | 'h2' | 'h3' | 'h4'>> = {
  '1': 'h1',
  '2': 'h2',
  '3': 'h3',
  '4': 'h4'
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnHeading',
  props: {
    text: 'string',
    level: { type: 'string', options: ['1', '2', '3', '4'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'typography',
    title: { zh: '标题', en: 'Heading' },
    label: 'Heading',
    description: { zh: '一级到四级标题元素', en: 'Heading element, level 1 to 4.' },
    examples: [
      {
        text: { zh: '订单', en: 'Orders' },
        level: '1',
        className: 'text-2xl font-semibold',
        testId: 'shadcn-heading'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Heading element showing `text`; level 1 when `level` is not set or unknown. */
export function ShadcnHeading(props: IShadcnHeadingProps) {
  /** Requested level; level 1 when unset. */
  const level = props.level ?? '1'
  /** Element for the level, read only from the table's own keys so prototype names miss. */
  const Tag = Object.hasOwn(HEADING_TAGS, level) ? HEADING_TAGS[level] : 'h1'
  return (
    <Tag
      data-slot="heading"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </Tag>
  )
}
