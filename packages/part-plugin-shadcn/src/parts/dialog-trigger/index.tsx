/**
 * Shadcn dialog trigger part (`shadcn:dialog-trigger`): makes the node metadata composes inside it
 * open the dialog.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnDialogTrigger`. */
type IShadcnDialogTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDialogTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dialog' }] },
    category: 'overlay',
    title: { zh: '对话框触发器', en: 'Dialog trigger' },
    label: 'Dialog trigger',
    description: { zh: '点击或悬停时打开对话框的节点', en: 'Node that opens the dialog.' },
    examples: [{ className: 'inline-flex', testId: 'shadcn-dialog-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the dialog. */
export function ShadcnDialogTrigger(props: IShadcnDialogTriggerProps) {
  return (
    <DialogPrimitive.Trigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </DialogPrimitive.Trigger>
  )
}
