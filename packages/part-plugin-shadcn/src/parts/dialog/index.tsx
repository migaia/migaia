/**
 * Shared shadcn Dialog root part (`shadcn:dialog`): holds the open state of a Radix Dialog.
 * Metadata composes its trigger and a content part (`shadcn:dialog-content`, `shadcn:sheet-content`
 * or `shadcn:drawer-content`) inside it.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialog`. */
type IShadcnDialogProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Dialog', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDialog',
  container: true,
  props: { open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '对话框', en: 'Dialog' },
    label: 'Dialog',
    description: {
      zh: '对话框根节点；触发器与内容由 shadcn:dialog-* 组合',
      en: 'Dialog root; compose its trigger and content from shadcn:dialog-* parts.'
    },
    examples: [{ defaultOpen: false }, { open: true }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Dialog root around the trigger and content parts metadata composes. */
export function ShadcnDialog(props: IShadcnDialogProps) {
  return (
    <DialogPrimitive.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.children}
    </DialogPrimitive.Root>
  )
}
