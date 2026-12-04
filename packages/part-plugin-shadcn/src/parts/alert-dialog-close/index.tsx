/**
 * Shadcn alert-dialog close part (`shadcn:alert-dialog-close`): the corner close icon of an alert
 * dialog. A click reports `cancel` and closes the dialog; `label` is its accessible name.
 */
import { useContext } from 'react'
import { X } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { AlertDialogDismissContext } from '../../ui/alert-dialog-state.ts'

/** Props accepted by `ShadcnAlertDialogClose`. */
type IShadcnAlertDialogCloseProps = {
  readonly label?: string
  readonly testId?: string
  readonly onCancel?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'closes the Radix AlertDialog it sits in', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogClose',
  marker: 'attrs',
  props: { label: 'string', className: 'string', testId: 'string' },
  events: ['cancel'],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:alert-dialog', props: { open: true } },
        { part: 'shadcn:alert-dialog-content' }
      ]
    },
    category: 'overlay',
    title: { zh: '确认对话框关闭按钮', en: 'Alert dialog close' },
    label: 'Alert dialog close',
    description: {
      zh: '取消并关闭确认对话框的角落图标按钮',
      en: 'Corner icon button that cancels and closes the alert dialog.'
    },
    examples: [
      {
        label: { zh: '关闭', en: 'Close' },
        className: 'top-3',
        testId: 'shadcn-alert-dialog-close'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports the cancel, then closes the alert dialog. */
function cancelAndClose(dismiss: () => void, onCancel: (() => void) | undefined): void {
  onCancel?.()
  dismiss()
}

/** Corner close icon of an alert dialog. */
export function ShadcnAlertDialogClose(props: IShadcnAlertDialogCloseProps) {
  /** Closes the enclosing alert dialog. */
  const dismiss = useContext(AlertDialogDismissContext)
  return (
    <button
      type="button"
      aria-label={props.label}
      data-slot="alert-dialog-close"
      onClick={() => cancelAndClose(dismiss, props.onCancel)}
      className={`absolute top-4 right-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <X className="size-4" />
    </button>
  )
}
