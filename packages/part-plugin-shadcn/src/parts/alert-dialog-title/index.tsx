/** Shadcn alert dialog title part (`shadcn:alert-dialog-title`): the alert dialog title text. */
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAlertDialogTitle`. */
type IShadcnAlertDialogTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog text', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogTitle',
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
    title: { zh: '确认标题', en: 'Alert dialog title' },
    label: 'Alert dialog title',
    description: { zh: '确认标题文字', en: 'Alert dialog title text.' },
    examples: [
      {
        text: { zh: '确定删除？', en: 'Delete this record?' },
        className: 'max-w-xs',
        testId: 'shadcn-alert-dialog-title'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The alert dialog title text. */
export function ShadcnAlertDialogTitle(props: IShadcnAlertDialogTitleProps) {
  return (
    <AlertDialogPrimitive.Title
      className={`text-base font-semibold ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </AlertDialogPrimitive.Title>
  )
}
