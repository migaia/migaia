/**
 * Shadcn alert dialog description part (`shadcn:alert-dialog-description`): the alert dialog
 * description text.
 */
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAlertDialogDescription`. */
type IShadcnAlertDialogDescriptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog text', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogDescription',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:alert-dialog', props: { open: true } },
        { part: 'shadcn:alert-dialog-content' }
      ]
    },
    category: 'overlay',
    title: { zh: '确认说明', en: 'Alert dialog description' },
    label: 'Alert dialog description',
    description: { zh: '确认说明文字', en: 'Alert dialog description text.' },
    examples: [
      {
        text: { zh: '此操作无法撤销。', en: 'This cannot be undone.' },
        className: 'max-w-xs',
        testId: 'shadcn-alert-dialog-description'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The alert dialog description text. */
export function ShadcnAlertDialogDescription(props: IShadcnAlertDialogDescriptionProps) {
  return (
    <AlertDialogPrimitive.Description
      className={`text-sm text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </AlertDialogPrimitive.Description>
  )
}
