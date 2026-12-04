/**
 * Shared shadcn AlertDialog root part (`shadcn:alert-dialog`): holds the open state of a Radix
 * AlertDialog and lets the parts inside close it. Metadata composes its trigger, content, title,
 * description, close, cancel and action parts.
 */
import { useState, type ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import {
  AlertDialogDismissContext,
  updateAlertDialogOpen,
  type IAlertDialogControl
} from '../../ui/alert-dialog-state.ts'

/** Props accepted by `ShadcnAlertDialog`. */
type IShadcnAlertDialogProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: {
    reason: 'wraps Radix AlertDialog, which cannot close on an outside click by itself',
    kind: 'third-party',
    transient: ['internalOpen']
  },
  library: 'shadcn',
  component: 'ShadcnAlertDialog',
  container: true,
  props: { open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '确认对话框', en: 'Alert dialog' },
    label: 'Alert dialog',
    description: {
      zh: '需要用户确认的对话框根节点；内容由 shadcn:alert-dialog-* 组合',
      en: 'Confirmation dialog root; compose its parts from shadcn:alert-dialog-* parts.'
    },
    examples: [{ defaultOpen: false }, { open: true }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix AlertDialog root that owns the open state and shares a dismiss function. */
export function ShadcnAlertDialog(props: IShadcnAlertDialogProps) {
  /** Open state used when the page does not control `open`. */
  const [internalOpen, setInternalOpen] = useState(props.defaultOpen === true)
  /** How open-state changes are applied and reported. */
  const control: IAlertDialogControl = {
    isControlled: props.open !== undefined,
    setInternalOpen,
    onOpenChange: props.onOpenChange
  }
  return (
    <AlertDialogDismissContext.Provider value={() => updateAlertDialogOpen(false, control)}>
      <AlertDialogPrimitive.Root
        open={props.open ?? internalOpen}
        onOpenChange={(next) => updateAlertDialogOpen(next, control)}
      >
        {props.children}
      </AlertDialogPrimitive.Root>
    </AlertDialogDismissContext.Provider>
  )
}
