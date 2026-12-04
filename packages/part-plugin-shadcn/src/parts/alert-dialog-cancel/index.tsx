/**
 * Shadcn alert-dialog cancel part (`shadcn:alert-dialog-cancel`): the node metadata composes inside
 * it closes the alert dialog and reports `cancel` when clicked.
 */
import type { ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnAlertDialogCancel`. */
type IShadcnAlertDialogCancelProps = {
  readonly testId?: string
  readonly children?: ReactNode
  readonly onCancel?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog Cancel', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogCancel',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: ['cancel'],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:alert-dialog', props: { open: true } },
        { part: 'shadcn:alert-dialog-content' }
      ]
    },
    category: 'overlay',
    title: { zh: '确认对话框取消', en: 'Alert dialog cancel' },
    label: 'Alert dialog cancel',
    description: {
      zh: '取消并关闭确认对话框的节点',
      en: 'Node that closes the alert dialog and reports `cancel`.'
    },
    examples: [{ className: 'inline-flex', testId: 'shadcn-alert-dialog-cancel' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Wraps the composed node in the Radix AlertDialog Cancel. */
export function ShadcnAlertDialogCancel(props: IShadcnAlertDialogCancelProps) {
  return (
    <AlertDialogPrimitive.Cancel asChild>
      <TriggerSlot
        onClick={() => props.onCancel?.()}
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </AlertDialogPrimitive.Cancel>
  )
}
