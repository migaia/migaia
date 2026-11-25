/**
 * Shared shadcn Dialog part (`shadcn:dialog`) backed by Radix Dialog with optional trigger and
 * header.
 */
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDialog`. */
type IShadcnDialogProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  readonly showClose?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'ShadcnDialog',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    showClose: 'boolean',
    testId: 'string'
  },
  events: ['openChange'],
  editor: {
    category: 'overlay',
    label: 'Dialog',
    description: 'Modal dialog overlay backed by Radix Dialog with focus trap and Esc dismiss.',
    examples: [
      {
        title: 'Confirm action',
        description: 'This change cannot be undone.',
        triggerLabel: 'Open Dialog'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Radix Dialog overlay rendering optional trigger, header, close button, and body
 * children.
 */
export function ShadcnDialog(props: IShadcnDialogProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <DialogPrimitive.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.triggerLabel ? (
        <DialogPrimitive.Trigger asChild>
          <Button variant="outline">{props.triggerLabel}</Button>
        </DialogPrimitive.Trigger>
      ) : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          data-slot="dialog-content"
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
