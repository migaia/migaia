/**
 * Shadcn alert-dialog action part (`shadcn:alert-dialog-action`): the node metadata composes inside
 * it closes the alert dialog and reports `confirm` when clicked.
 */
import type { ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnAlertDialogAction`. */
type IShadcnAlertDialogActionProps = {
  readonly testId?: string
  readonly children?: ReactNode
  readonly onConfirm?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog Action', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogAction',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: ['confirm'],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:alert-dialog', props: { open: true } },
        { part: 'shadcn:alert-dialog-content' }
      ]
    },
    category: 'overlay',
    title: { zh: '确认对话框确认', en: 'Alert dialog action' },
    label: 'Alert dialog action',
    description: {
      zh: '确认并关闭确认对话框的节点',
      en: 'Node that closes the alert dialog and reports `confirm`.'
    },
    examples: [{ className: 'inline-flex', testId: 'shadcn-alert-dialog-action' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Wraps the composed node in the Radix AlertDialog Action. */
export function ShadcnAlertDialogAction(props: IShadcnAlertDialogActionProps) {
  return (
    <AlertDialogPrimitive.Action asChild>
      <TriggerSlot
        onClick={() => props.onConfirm?.()}
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </AlertDialogPrimitive.Action>
  )
}
