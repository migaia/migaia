/** Shadcn dialog description part (`shadcn:dialog-description`): the dialog description text. */
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialogDescription`. */
type IShadcnDialogDescriptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog text', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDialogDescription',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框说明', en: 'Dialog description' },
    label: 'Dialog description',
    description: { zh: '对话框说明文字', en: 'Dialog description text.' },
    examples: [
      {
        text: { zh: '修改后点击保存。', en: 'Save when you are done.' },
        className: 'max-w-xs',
        testId: 'shadcn-dialog-description'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The dialog description text. */
export function ShadcnDialogDescription(props: IShadcnDialogDescriptionProps) {
  return (
    <DialogPrimitive.Description
      className={`text-sm text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </DialogPrimitive.Description>
  )
}
