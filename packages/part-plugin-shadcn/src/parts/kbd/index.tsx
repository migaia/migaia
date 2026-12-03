/** Shared shadcn Kbd part (`shadcn:kbd`) rendering keyboard shortcut keycaps. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnKbd`. */
type IShadcnKbdProps = {
  readonly keys?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnKbd',
  props: {
    keys: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '快捷键标签', en: 'Kbd' },
    label: 'Kbd',
    description: {
      zh: '展示键盘快捷键组合的样式标签',
      en: 'Inline keyboard shortcut badge displaying key combinations.'
    },
    examples: [{ testId: 'shadcn-kbd', keys: '⌘K' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn `<kbd>` shortcut indicator pill. */
export function ShadcnKbd(props: IShadcnKbdProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <kbd
      data-slot="kbd"
      className={`inline-flex h-5 items-center rounded border bg-muted px-1.5 font-mono text-[11px] font-medium text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.keys ?? ''}
    </kbd>
  )
}
