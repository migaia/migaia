/**
 * Shadcn alert-dialog content part (`shadcn:alert-dialog-content`): the centered panel and overlay
 * of an alert dialog. Escape closes it unless `dismiss.escape` is false; an outside click closes it
 * only when `dismiss.outside` is true.
 */
import { useContext, type ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { AlertDialogDismissContext } from '../../ui/alert-dialog-state.ts'
import { guardDismiss, type IOverlayDismiss } from '../../ui/overlay-dismiss.ts'

/** Props accepted by `ShadcnAlertDialogContent`. */
type IShadcnAlertDialogContentProps = {
  readonly dismiss?: IOverlayDismiss
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog content and overlay', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogContent',
  marker: 'attrs',
  container: true,
  props: { dismiss: 'object', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:alert-dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '确认对话框内容', en: 'Alert dialog content' },
    label: 'Alert dialog content',
    description: {
      zh: '确认对话框的居中面板与遮罩',
      en: 'Centered panel and overlay of an alert dialog.'
    },
    examples: [
      { dismiss: { outside: true }, className: 'max-w-sm', testId: 'shadcn-alert-dialog-content' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Closes the alert dialog from an overlay click when outside dismissal is allowed. */
function dismissOutside(dismiss: () => void, allowed: boolean): void {
  if (allowed) dismiss()
}

/** Centered Radix AlertDialog panel around the parts metadata composes inside it. */
export function ShadcnAlertDialogContent(props: IShadcnAlertDialogContentProps) {
  /** Closes the enclosing alert dialog. */
  const dismiss = useContext(AlertDialogDismissContext)
  /** Whether Escape closes the dialog. */
  const escapeAllowed = props.dismiss?.escape !== false
  /** Whether an outside click closes the dialog. */
  const outsideAllowed = props.dismiss?.outside === true
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay
        data-slot="alert-dialog-overlay"
        className="fixed inset-0 z-50 bg-black/50"
        onClick={() => dismissOutside(dismiss, outsideAllowed)}
      />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        data-dismiss-escape={String(escapeAllowed)}
        data-dismiss-outside={String(outsideAllowed)}
        onEscapeKeyDown={(event) => guardDismiss(event, escapeAllowed)}
        className={`fixed top-1/2 left-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-background p-6 shadow-lg ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  )
}
