/**
 * Shadcn toast part (`shadcn:toast`): a fixed notification frame. Metadata composes
 * `shadcn:toast-title`, `shadcn:toast-description`, `shadcn:toast-action` and `shadcn:toast-close`
 * inside it and leaves out the pieces it does not need. The toast reports `dismiss` and
 * `openChange(false)` when its timer runs out, its close part is pressed or it is swiped aside.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { isToastSwipe, scheduleToastDismiss, ToastScope } from '../../toast-scope.ts'

/** Allowed toast visual variants. */
type IToastVariant = 'default' | 'success' | 'warning' | 'destructive'

/** Allowed toast viewport corners. */
type IToastPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Props accepted by `ShadcnToast`. */
type IShadcnToastProps = {
  readonly open?: boolean
  readonly variant?: IToastVariant
  readonly position?: IToastPosition
  readonly duration?: number
  readonly swipeToDismiss?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onDismiss?: () => void
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnToast',
  container: true,
  props: {
    open: 'boolean',
    variant: { type: 'string', options: ['default', 'success', 'warning', 'destructive'] },
    position: { type: 'string', options: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] },
    duration: 'number',
    swipeToDismiss: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['dismiss', 'openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'feedback',
    title: { zh: '消息提示', en: 'Toast' },
    label: 'Toast',
    description: {
      zh: '不打断操作的消息提示，到时、点关闭或横向滑动时关闭',
      en: 'Non-blocking notification closed by its timer, its close part or a sideways swipe.'
    },
    examples: [
      {
        open: true,
        variant: 'success',
        position: 'bottom-right',
        duration: 4000,
        swipeToDismiss: true,
        className: 'w-96',
        testId: 'shadcn-toast'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports the toast closed through `onDismiss` and `onOpenChange(false)`. */
function dismissToast(props: IShadcnToastProps): void {
  props.onDismiss?.()
  props.onOpenChange?.(false)
}

/** Fixed notification frame sharing its dismiss reporter with the composed close part. */
export function ShadcnToast(props: IShadcnToastProps) {
  /** Whether the toast shows; it shows unless `open` is false. */
  const open = props.open !== false
  /** Whether a sideways swipe dismisses; on unless `swipeToDismiss` is false. */
  const swipe = props.swipeToDismiss !== false
  /** Pointer X where the current press started, or null outside a press. */
  const pressX = useRef<number | null>(null)
  /** Scope for the close part; rebuilt when a listener changes. */
  const scope = useMemo(
    () => ({ dismiss: () => dismissToast(props) }),
    [props.onDismiss, props.onOpenChange]
  )
  /**
   * Latest dismiss reporter. The timer reads it when it fires, so a new listener identity on
   * re-render, as generated template handlers produce, does not restart the countdown.
   */
  const dismissRef = useRef(scope.dismiss)
  useEffect(() => {
    dismissRef.current = scope.dismiss
  }, [scope])
  useEffect(
    () => scheduleToastDismiss(open, props.duration ?? 0, () => dismissRef.current()),
    [open, props.duration]
  )
  return (
    <ToastScope.Provider value={scope}>
      <div
        role="status"
        aria-live="polite"
        data-slot="toast"
        data-variant={props.variant ?? 'default'}
        data-position={props.position ?? 'bottom-right'}
        data-swipe-dismiss={String(swipe)}
        hidden={!open}
        className={`fixed z-50 flex w-80 items-start gap-3 rounded-lg border border-border bg-background p-3 text-foreground shadow-lg data-[position=bottom-left]:bottom-4 data-[position=bottom-left]:left-4 data-[position=bottom-right]:right-4 data-[position=bottom-right]:bottom-4 data-[position=top-left]:top-4 data-[position=top-left]:left-4 data-[position=top-right]:top-4 data-[position=top-right]:right-4 data-[variant=destructive]:border-destructive/50 data-[variant=destructive]:bg-destructive/10 data-[variant=destructive]:text-destructive data-[variant=success]:border-emerald-500/40 data-[variant=success]:bg-emerald-50 data-[variant=success]:text-emerald-950 dark:data-[variant=success]:bg-emerald-950/60 dark:data-[variant=success]:text-emerald-100 data-[variant=warning]:border-amber-500/40 data-[variant=warning]:bg-amber-50 data-[variant=warning]:text-amber-950 dark:data-[variant=warning]:bg-amber-950/60 dark:data-[variant=warning]:text-amber-100 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onPointerDown={(event) => {
          pressX.current = swipe ? event.clientX : null
        }}
        onPointerUp={(event) => {
          if (isToastSwipe(pressX.current, event.clientX)) scope.dismiss()
          pressX.current = null
        }}
      >
        {props.children}
      </div>
    </ToastScope.Provider>
  )
}
