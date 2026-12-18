/**
 * Shadcn dialog content part (`shadcn:dialog-content`): the centered panel of a dialog with its
 * overlay. `dismiss` decides whether Escape and an outside click close it.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { guardDismiss, type IOverlayDismiss } from '../../ui/overlay-dismiss.ts'

/** Props accepted by `ShadcnDialogContent`. */
type IShadcnDialogContentProps = {
  readonly dismiss?: IOverlayDismiss
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog content and overlay', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:dialog'],
  component: 'ShadcnDialogContent',
  marker: 'attrs',
  container: true,
  props: { dismiss: 'object', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框内容', en: 'Dialog content' },
    label: 'Dialog content',
    description: {
      zh: '居中显示的对话框面板与遮罩',
      en: 'Centered dialog panel with its overlay.'
    },
    examples: [
      {
        dismiss: { escape: true, outside: false },
        className: 'max-w-md',
        testId: 'shadcn-dialog-content'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Centered Radix Dialog panel around the parts metadata composes inside it. */
export function ShadcnDialogContent(props: IShadcnDialogContentProps) {
  /** Whether Escape closes the dialog. */
  const escapeAllowed = props.dismiss?.escape !== false
  /** Whether an outside click closes the dialog. */
  const outsideAllowed = props.dismiss?.outside !== false
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]"
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-dismiss-escape={String(escapeAllowed)}
        data-dismiss-outside={String(outsideAllowed)}
        onEscapeKeyDown={(event) => guardDismiss(event, escapeAllowed)}
        onPointerDownOutside={(event) => guardDismiss(event, outsideAllowed)}
        onInteractOutside={(event) => guardDismiss(event, outsideAllowed)}
        className={`fixed top-1/2 left-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-background p-6 shadow-lg ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
