/**
 * Shadcn toast action part (`shadcn:toast-action`): a small outline button inside a `shadcn:toast`
 * that reports `press`, for example to undo the change the toast announces.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { Button } from '../../ui/button.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToastAction`. */
type IShadcnToastActionProps = {
  readonly text?: string
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:menu-row'],
  component: 'ShadcnToastAction',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: ['press'],
  editor: {
    preview: { parents: [{ part: 'shadcn:toast' }] },
    category: 'feedback',
    title: { zh: '提示操作', en: 'Toast action' },
    label: 'Toast action',
    description: { zh: '提示里的操作按钮，点击时上报', en: 'Button in a toast reporting press.' },
    examples: [
      { text: { zh: '撤销', en: 'Undo' }, className: 'shrink-0', testId: 'shadcn-toast-action' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Outline button showing `text`. */
export function ShadcnToastAction(props: IShadcnToastActionProps) {
  return (
    <Button
      size="xs"
      variant="outline"
      data-slot="toast-action"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => props.onPress?.()}
    >
      {props.text}
    </Button>
  )
}
