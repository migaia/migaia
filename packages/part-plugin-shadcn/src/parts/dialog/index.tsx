/**
 * Shared shadcn Dialog part (`shadcn:dialog`) backed by Radix Dialog with optional trigger and
 * header.
 */
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Dismiss trigger configuration for `ShadcnDialog`. */
export type IDialogDismiss = {
  /** Whether pressing Escape closes the dialog (defaults to `true`). */
  readonly escape?: boolean
  /** Whether clicking outside the dialog closes it (defaults to `true`). */
  readonly outside?: boolean
}

/** Props accepted by `ShadcnDialog`. */
type IShadcnDialogProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly showClose?: boolean
  readonly dismiss?: IDialogDismiss
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

/** Prevents a Radix dismiss event when the corresponding policy flag is false. */
function guardDialogDismiss(event: Event, allowed: boolean): void {
  if (!allowed) event.preventDefault()
}

export default definePart({
  escape: { reason: 'wraps Radix Dialog', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnDialog',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    showClose: 'boolean',
    dismiss: 'object',
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '对话框', en: 'Dialog' },
    label: 'Dialog',
    description: {
      zh: '模态对话框容器，用于表单与详情展示',
      en: 'Modal dialog overlay backed by Radix Dialog with focus trap and Esc dismiss.'
    },
    examples: [
      {
        title: { zh: '确认操作', en: 'Confirm action' },
        description: { zh: '此更改无法撤销。', en: 'This change cannot be undone.' },
        triggerLabel: { zh: '打开弹窗', en: 'Open Dialog' }
      },
      { open: true, defaultOpen: true, showClose: true, dismiss: {}, testId: 'shadcn-dialog' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Radix Dialog overlay rendering optional trigger, header, close button, and body
 * children.
 */
export function ShadcnDialog(props: IShadcnDialogProps) {
  /** Whether Escape closes the dialog (default `true`). */
  const escapeAllowed = props.dismiss?.escape !== false
  /** Whether clicking outside closes the dialog (default `true`). */
  const outsideAllowed = props.dismiss?.outside !== false
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <DialogPrimitive.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.trigger !== undefined ? (
        <DialogPrimitive.Trigger asChild>
          <TriggerSlot>{props.trigger}</TriggerSlot>
        </DialogPrimitive.Trigger>
      ) : props.triggerLabel ? (
        <DialogPrimitive.Trigger asChild>
          <Button variant="outline">{props.triggerLabel}</Button>
        </DialogPrimitive.Trigger>
      ) : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-slot="dialog-overlay"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]"
        />
        <DialogPrimitive.Content
          data-slot="dialog-content"
          data-dismiss-escape={escapeAllowed ? 'true' : 'false'}
          data-dismiss-outside={outsideAllowed ? 'true' : 'false'}
          onEscapeKeyDown={(event) => guardDialogDismiss(event, escapeAllowed)}
          onPointerDownOutside={(event) => guardDialogDismiss(event, outsideAllowed)}
          onInteractOutside={(event) => guardDialogDismiss(event, outsideAllowed)}
          className={`fixed top-1/2 left-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border bg-background p-6 shadow-lg ${props.className ?? ''}`}
          style={props.style}
          {...(props.attrs as object)}
          {...testAttr}
        >
          {props.title || props.description ? (
            <div className="flex flex-col gap-1.5 text-left">
              {props.title ? (
                <DialogPrimitive.Title className="text-base font-semibold">
                  {props.title}
                </DialogPrimitive.Title>
              ) : null}
              {props.description ? (
                <DialogPrimitive.Description className="text-sm text-muted-foreground">
                  {props.description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
          ) : null}
          {props.children}
          {props.showClose !== false ? (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute top-4 right-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
