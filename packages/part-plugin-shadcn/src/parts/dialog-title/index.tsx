/** Shadcn dialog title part (`shadcn:dialog-title`): the dialog title text. */
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialogTitle`. */
type IShadcnDialogTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog text', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDialogTitle',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框标题', en: 'Dialog title' },
    label: 'Dialog title',
    description: { zh: '对话框标题文字', en: 'Dialog title text.' },
    examples: [
      {
        text: { zh: '编辑资料', en: 'Edit profile' },
        className: 'max-w-xs',
        testId: 'shadcn-dialog-title'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The dialog title text. */
export function ShadcnDialogTitle(props: IShadcnDialogTitleProps) {
  return (
    <DialogPrimitive.Title
      className={`text-base font-semibold ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </DialogPrimitive.Title>
  )
}
