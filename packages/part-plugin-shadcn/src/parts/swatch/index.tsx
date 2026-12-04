/**
 * Shadcn swatch part (`shadcn:swatch`): a decorative colour chip filled with `color`. Metadata
 * cannot bind inline styles, so a table or legend places this leaf beside the colour value text.
 * The chip is hidden from assistive technology; the text next to it names the colour.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSwatch`. */
type IShadcnSwatchProps = {
  readonly color?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSwatch',
  props: { color: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '色块', en: 'Swatch' },
    label: 'Swatch',
    description: {
      zh: '以给定颜色填充的装饰色块，旁边的文字说明颜色值',
      en: 'Decorative chip filled with a colour; the text beside it names the value.'
    },
    examples: [{ color: '#2563eb', className: 'size-4 rounded', testId: 'shadcn-swatch' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Inline chip whose background is `color`, merged after any root style. */
export function ShadcnSwatch(props: IShadcnSwatchProps) {
  return (
    <span
      data-slot="swatch"
      aria-hidden="true"
      className={`inline-block shrink-0 ${props.className ?? ''}`}
      style={{ ...props.style, background: props.color }}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    />
  )
}
