/**
 * Shared shadcn AlertDialog part (`shadcn:alert-dialog`) backed by Radix AlertDialog. Defaults to
 * closing on close icon, Cancel button, and Esc while ignoring outside clicks; callers may override
 * with `dismiss: { escape?, outside? }`.
 */
import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Dismiss trigger configuration for `ShadcnAlertDialog`. */
export type IAlertDialogDismiss = {
  /** Whether pressing Escape closes the dialog (defaults to `true`). */
  readonly escape?: boolean
  /** Whether clicking outside the dialog closes it (defaults to `false`). */
  readonly outside?: boolean
}

/** Props accepted by `ShadcnAlertDialog`. */
type IShadcnAlertDialogProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly confirmLabel?: string
  readonly cancelLabel?: string
  readonly destructive?: boolean
  readonly showClose?: boolean
  readonly dismiss?: IAlertDialogDismiss
  readonly testId?: string
  readonly children?: ReactNode
  readonly onConfirm?: () => void
  readonly onCancel?: () => void
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

/** Updates uncontrolled state (when applicable) and notifies `onOpenChange`. */
function updateAlertDialogOpen(
  next: boolean,
  isControlled: boolean,
  setInternalOpen: (open: boolean) => void,
  onOpenChange: ((open: boolean) => void) | undefined
): void {
  if (!isControlled) setInternalOpen(next)
  onOpenChange?.(next)
}

/** Prevents Escape key dismissal when `escapeAllowed` is false. */
function handleAlertDialogEscape(event: Event, escapeAllowed: boolean): void {
  if (!escapeAllowed) event.preventDefault()
}

export default definePart({
  escape: { reason: 'wraps Radix AlertDialog', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnAlertDialog',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    confirmLabel: 'string',
    cancelLabel: 'string',
    destructive: 'boolean',
    showClose: 'boolean',
    dismiss: 'object',
    testId: 'string'
  },
  events: ['confirm', 'cancel', 'openChange'],
  editor: {
    category: 'overlay',
    title: { zh: '确认弹窗', en: 'Alert Dialog' },
    label: 'Alert Dialog',
    description: {
      zh: '需要用户明确确认的阻断式确认弹窗',
      en: 'Blocking confirmation modal requiring explicit confirm or cancel response.'
    },
    examples: [
      {
        triggerLabel: { zh: '打开确认弹窗', en: 'Open Confirm Dialog' },
        title: { zh: '确认删除该项？', en: 'Delete item?' },
        description: { zh: '此操作不可撤销。', en: 'This action is permanent.' },
        confirmLabel: { zh: '删除', en: 'Delete' },
        cancelLabel: { zh: '取消', en: 'Cancel' },
        destructive: true
      },
      { open: true, defaultOpen: true, showClose: true, dismiss: {}, testId: 'shadcn-alert-dialog' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix AlertDialog emitting confirm, cancel, and openChange events. */
export function ShadcnAlertDialog(props: IShadcnAlertDialogProps) {
  /** Uncontrolled open state when `props.open` is omitted. */
  const [internalOpen, setInternalOpen] = useState(props.defaultOpen === true)
  /** True when `open` is controlled by the caller. */
  const isControlled = props.open !== undefined
  /** Resolved open state passed to Radix AlertDialog. */
  const resolvedOpen = isControlled ? props.open : internalOpen
  /** Whether Escape closes the dialog (default `true`). */
  const escapeAllowed = props.dismiss?.escape !== false
  /** Whether clicking the backdrop closes the dialog (default `false`). */
  const outsideAllowed = props.dismiss?.outside === true
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)

  return (
    <AlertDialogPrimitive.Root
      open={resolvedOpen}
      onOpenChange={(next) =>
        updateAlertDialogOpen(next, isControlled, setInternalOpen, props.onOpenChange)
      }
    >
      {props.trigger !== undefined ? (
        <AlertDialogPrimitive.Trigger asChild>
          <TriggerSlot>{props.trigger}</TriggerSlot>
        </AlertDialogPrimitive.Trigger>
      ) : props.triggerLabel ? (
        <AlertDialogPrimitive.Trigger asChild>
          <Button variant={props.destructive ? 'destructive' : 'outline'}>
            {props.triggerLabel}
          </Button>
        </AlertDialogPrimitive.Trigger>
      ) : null}
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          data-slot="alert-dialog-overlay"
          className="fixed inset-0 z-50 bg-black/50"
          onClick={() => {
            if (!outsideAllowed) return
            props.onCancel?.()
            updateAlertDialogOpen(false, isControlled, setInternalOpen, props.onOpenChange)
          }}
        />
        <AlertDialogPrimitive.Content
          data-slot="alert-dialog-content"
          data-dismiss-escape={escapeAllowed ? 'true' : 'false'}
          data-dismiss-outside={outsideAllowed ? 'true' : 'false'}
          onEscapeKeyDown={(event) => handleAlertDialogEscape(event, escapeAllowed)}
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
          {props.showClose !== false ? (
            <button
              type="button"
              aria-label="Close"
              data-slot="alert-dialog-close"
              onClick={() => {
                props.onCancel?.()
                updateAlertDialogOpen(false, isControlled, setInternalOpen, props.onOpenChange)
              }}
              className="absolute top-4 right-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          ) : null}
          <div className="flex justify-end gap-2">
            <AlertDialogPrimitive.Cancel asChild>
              <Button variant="outline" onClick={() => props.onCancel?.()}>
                {props.cancelLabel ?? 'Cancel'}
              </Button>
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action asChild>
              <Button
                variant={props.destructive ? 'destructive' : 'default'}
                onClick={() => props.onConfirm?.()}
              >
                {props.confirmLabel ?? 'Continue'}
              </Button>
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}
