/**
 * Shared shadcn Drawer part (`shadcn:drawer`) rendering a bottom/edge slide-in drawer over Radix
 * Dialog.
 */
import type { ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Allowed drawer edge directions. */
type IDrawerDirection = 'bottom' | 'top' | 'left' | 'right'

/** Props accepted by `ShadcnDrawer`. */
type IShadcnDrawerProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly title?: string
  readonly description?: string
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly direction?: IDrawerDirection
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

/** Edge positioning classes keyed by drawer direction. */
const DIRECTION_CLASSES: Readonly<Record<IDrawerDirection, string>> = {
  bottom: 'inset-x-0 bottom-0 max-h-[80vh] rounded-t-xl border-t',
  top: 'inset-x-0 top-0 max-h-[80vh] rounded-b-xl border-b',
  left: 'inset-y-0 left-0 w-3/4 max-w-sm border-r',
  right: 'inset-y-0 right-0 w-3/4 max-w-sm border-l'
}

export default definePart({
  escape: { reason: 'wraps Radix Dialog', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnDrawer',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    title: 'string',
    description: 'string',
    triggerLabel: 'string',
    direction: { type: 'string', options: ['bottom', 'top', 'left', 'right'] },
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '抽屉', en: 'Drawer' },
    label: 'Drawer',
    description: {
      zh: '从屏幕边缘滑出的交互抽屉面板',
      en: 'Edge-docked mobile-friendly drawer panel with optional handle bar.'
    },
    examples: [
      {
        title: { zh: '筛选条件', en: 'Filters' },
        direction: 'bottom',
        triggerLabel: { zh: '打开抽屉', en: 'Open Drawer' }
      },
      {
        open: true,
        defaultOpen: true,
        description: { zh: '示例', en: 'Sample' },
        testId: 'shadcn-drawer'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Drawer panel sliding from the configured viewport edge. */
export function ShadcnDrawer(props: IShadcnDrawerProps) {
  /** Active slide direction defaulting to bottom. */
  const dir = props.direction ?? 'bottom'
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
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content
          data-slot="drawer-content"
          data-direction={dir}
          className={`fixed z-50 flex flex-col gap-3 bg-background p-4 shadow-lg ${DIRECTION_CLASSES[dir]} ${props.className ?? ''}`}
          style={props.style}
          {...(props.attrs as object)}
          {...testAttr}
        >
          {dir === 'bottom' ? <div className="mx-auto h-1.5 w-12 rounded-full bg-muted" /> : null}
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
          {props.children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
