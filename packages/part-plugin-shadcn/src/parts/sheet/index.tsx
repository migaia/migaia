/**
 * Shared shadcn Sheet part (`shadcn:sheet`) rendering a side/edge slide-over panel backed by Radix
 * Dialog.
 */
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed sheet slide-over sides. */
type ISheetSide = 'right' | 'left' | 'top' | 'bottom'

/** Props accepted by `ShadcnSheet`. */
type IShadcnSheetProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly side?: ISheetSide
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly triggerVariant?: 'default' | 'outline' | 'secondary' | 'ghost'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

/** Edge positioning classes keyed by sheet side. */
const SIDE_CLASSES: Readonly<Record<ISheetSide, string>> = {
  right: 'inset-y-0 right-0 h-full w-3/4 max-w-sm border-l',
  left: 'inset-y-0 left-0 h-full w-3/4 max-w-sm border-r',
  top: 'inset-x-0 top-0 border-b',
  bottom: 'inset-x-0 bottom-0 border-t'
}

export default definePart({
  escape: { reason: 'wraps Radix Dialog', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnSheet',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    side: { type: 'string', options: ['right', 'left', 'top', 'bottom'] },
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    triggerVariant: { type: 'string', options: ['default', 'outline', 'secondary', 'ghost'] },
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '侧边抽屉', en: 'Sheet' },
    label: 'Sheet',
    description: {
      zh: '从侧边滑出的扩展面板容器',
      en: 'Slide-over side panel for mobile navigation, inspectors, and detail drawers.'
    },
    examples: [
      {
        title: { zh: '导航菜单', en: 'Navigation' },
        side: 'left',
        triggerLabel: { zh: '打开菜单', en: 'Menu' }
      },
      {
        open: true,
        defaultOpen: true,
        description: { zh: '示例', en: 'Sample' },
        triggerVariant: 'default',
        testId: 'shadcn-sheet'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Sheet slide-over panel with optional trigger button and close icon. */
export function ShadcnSheet(props: IShadcnSheetProps) {
  /** Active sheet side defaulting to right. */
  const side = props.side ?? 'right'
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
          <Button variant={props.triggerVariant ?? 'outline'}>{props.triggerLabel}</Button>
        </DialogPrimitive.Trigger>
      ) : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content
          data-slot="sheet-content"
          data-side={side}
          className={`fixed z-50 flex flex-col gap-4 bg-background p-6 shadow-lg ${SIDE_CLASSES[side]} ${props.className ?? ''}`}
          style={props.style}
          {...(props.attrs as object)}
          {...testAttr}
        >
          {props.title || props.description ? (
            <div className="flex flex-col gap-1">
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
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute top-4 right-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
