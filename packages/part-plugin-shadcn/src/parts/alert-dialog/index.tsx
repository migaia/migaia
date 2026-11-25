/** Shared shadcn AlertDialog part (`shadcn:alert-dialog`) backed by Radix AlertDialog. */
import type { ReactNode } from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAlertDialog`. */
type IShadcnAlertDialogProps = {
  readonly open?: boolean
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  readonly confirmLabel?: string
  readonly cancelLabel?: string
  readonly destructive?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onConfirm?: () => void
  readonly onCancel?: () => void
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'ShadcnAlertDialog',
  container: true,
  props: {
    open: 'boolean',
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    confirmLabel: 'string',
    cancelLabel: 'string',
    destructive: 'boolean',
    testId: 'string'
  },
  events: ['confirm', 'cancel', 'openChange'],
  editor: {
    category: 'overlay',
    label: 'Alert Dialog',
    description: 'Blocking confirmation modal requiring explicit confirm or cancel response.',
    examples: [
      {
        title: 'Delete item?',
        description: 'This action is permanent.',
        confirmLabel: 'Delete',
        destructive: true
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix AlertDialog emitting confirm, cancel, and openChange events. */
export function ShadcnAlertDialog(props: IShadcnAlertDialogProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <AlertDialogPrimitive.Root
      open={props.open}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.triggerLabel ? (
        <AlertDialogPrimitive.Trigger asChild>
          <Button variant={props.destructive ? 'destructive' : 'outline'}>
            {props.triggerLabel}
          </Button>
        </AlertDialogPrimitive.Trigger>
      ) : null}
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <AlertDialogPrimitive.Content
          role="alertdialog"
          data-slot="alert-dialog-content"
          className={`fixed top-1/2 left-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-background p-6 shadow-lg ${props.className ?? ''}`}
          style={props.style}
          {...(props.attrs as object)}
          {...testAttr}
        >
          {props.title ? (
            <AlertDialogPrimitive.Title className="text-base font-semibold">
              {props.title}
            </AlertDialogPrimitive.Title>
          ) : null}
          {props.description ? (
            <AlertDialogPrimitive.Description className="text-sm text-muted-foreground">
              {props.description}
            </AlertDialogPrimitive.Description>
          ) : null}
          {props.children}
          <div className="flex justify-end gap-2">
            <AlertDialogPrimitive.Close asChild>
              <Button variant="outline" onClick={() => props.onCancel?.()}>
                {props.cancelLabel ?? 'Cancel'}
              </Button>
            </AlertDialogPrimitive.Close>
            <AlertDialogPrimitive.Close asChild>
              <Button
                variant={props.destructive ? 'destructive' : 'default'}
                onClick={() => props.onConfirm?.()}
              >
                {props.confirmLabel ?? 'Continue'}
              </Button>
            </AlertDialogPrimitive.Close>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}
