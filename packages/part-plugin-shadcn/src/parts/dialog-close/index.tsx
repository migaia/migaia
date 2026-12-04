/**
 * Shadcn dialog close part (`shadcn:dialog-close`): the corner close icon of a dialog, sheet or
 * drawer. `label` is its accessible name.
 */
import { X } from 'lucide-react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialogClose`. */
type IShadcnDialogCloseProps = {
  readonly label?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog close', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDialogClose',
  marker: 'attrs',
  props: { label: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '对话框关闭按钮', en: 'Dialog close' },
    label: 'Dialog close',
    description: {
      zh: '关闭对话框的角落图标按钮',
      en: 'Corner icon button that closes the dialog.'
    },
    examples: [
      { label: { zh: '关闭', en: 'Close' }, className: 'top-3', testId: 'shadcn-dialog-close' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Corner close icon that closes the nearest Radix Dialog. */
export function ShadcnDialogClose(props: IShadcnDialogCloseProps) {
  return (
    <DialogPrimitive.Close
      aria-label={props.label}
      data-slot="dialog-close"
      className={`absolute top-4 right-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <X className="size-4" />
    </DialogPrimitive.Close>
  )
}
