/**
 * Shadcn alert dialog trigger part (`shadcn:alert-dialog-trigger`): makes the node metadata
 * composes inside it open the alert dialog.
 */
import type { ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnAlertDialogTrigger`. */
type IShadcnAlertDialogTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAlertDialogTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:alert-dialog' }] },
    category: 'overlay',
    title: { zh: '确认对话框触发器', en: 'Alert dialog trigger' },
    label: 'Alert dialog trigger',
    description: {
      zh: '点击或悬停时打开确认对话框的节点',
      en: 'Node that opens the alert dialog.'
    },
    examples: [{ className: 'inline-flex', testId: 'shadcn-alert-dialog-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the alert dialog. */
export function ShadcnAlertDialogTrigger(props: IShadcnAlertDialogTriggerProps) {
  return (
    <AlertDialogPrimitive.Trigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </AlertDialogPrimitive.Trigger>
  )
}
