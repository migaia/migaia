/**
 * Shared shadcn Toast part (`shadcn:toast`) supporting variant, duration, actionLabel, position,
 * and dismissible options.
 */
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Minimum horizontal swipe distance in pixels required to dismiss a toast. */
const SWIPE_DISMISS_THRESHOLD_PX = 48

/** Allowed toast visual variants. */
type IToastVariant = 'default' | 'success' | 'warning' | 'destructive'

/** Allowed toast viewport positions. */
type IToastPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Props accepted by `ShadcnToast`. */
type IShadcnToastProps = {
  readonly open?: boolean
  readonly title?: string
  readonly description?: string
  readonly variant?: IToastVariant
  readonly duration?: number
  readonly actionLabel?: string
  readonly position?: IToastPosition
  readonly dismissible?: boolean
  readonly swipeToDismiss?: boolean
  readonly testId?: string
  readonly onAction?: () => void
  readonly onDismiss?: () => void
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

/** Border and surface classes keyed by toast variant. */
const VARIANT_CLASSES: Readonly<Record<IToastVariant, string>> = {
  default: 'border-border bg-background text-foreground',
  success:
    'border-emerald-500/40 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100',
  warning:
    'border-amber-500/40 bg-amber-50 text-amber-950 dark:bg-amber-950/60 dark:text-amber-100',
  destructive: 'border-destructive/50 bg-destructive/10 text-destructive'
}

/** Fixed viewport positioning classes keyed by toast corner. */
const POSITION_CLASSES: Readonly<Record<IToastPosition, string>> = {
  'top-left': 'top-4 left-4',
  'top-right': 'top-4 right-4',
  'bottom-left': 'bottom-4 left-4',
  'bottom-right': 'bottom-4 right-4'
}

/** Schedules an auto-dismiss timer when `duration > 0` and returns its cleanup function. */
function scheduleToastDismiss(
  duration: number,
  onDismiss: (() => void) | undefined,
  onOpenChange: ((open: boolean) => void) | undefined
): (() => void) | undefined {
  if (duration <= 0) return undefined
  /** Active timeout handle cleared on cleanup. */
  const timer = setTimeout(() => {
    onDismiss?.()
    onOpenChange?.(false)
  }, duration)
  return () => clearTimeout(timer)
}

/** Dismisses a toast when a horizontal pointer swipe crosses the threshold. */
function finishToastSwipe(
  startX: number | null,
  endX: number,
  enabled: boolean,
  onDismiss: (() => void) | undefined,
  onOpenChange: ((open: boolean) => void) | undefined
): void {
  if (!enabled || startX === null) return
  if (Math.abs(endX - startX) >= SWIPE_DISMISS_THRESHOLD_PX) {
    onDismiss?.()
    onOpenChange?.(false)
  }
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnToast',
  props: {
    open: 'boolean',
    title: 'string',
    description: 'string',
    variant: { type: 'string', options: ['default', 'success', 'warning', 'destructive'] },
    duration: 'number',
    actionLabel: 'string',
    position: { type: 'string', options: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] },
    dismissible: 'boolean',
    swipeToDismiss: 'boolean',
    testId: 'string'
  },
  events: ['action', 'dismiss', 'openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'feedback',
    title: { zh: '消息提示', en: 'Toast' },
    label: 'Toast',
    description: {
      zh: '轻量级非阻断操作反馈消息提示',
      en: 'Non-blocking notification toast with variant, duration, action button, position, and dismissible toggle.'
    },
    examples: [
      {
        open: true,
        title: { zh: '已保存', en: 'Saved' },
        description: { zh: '更改已成功保存。', en: 'Changes stored.' },
        variant: 'success',
        duration: 4000,
        position: 'bottom-right',
        dismissible: true
      },
      { actionLabel: { zh: '示例', en: 'Sample' }, swipeToDismiss: true, testId: 'shadcn-toast' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Toast notification honoring variant, auto-dismiss duration, action, position, and
 * dismissible flag.
 */
export function ShadcnToast(props: IShadcnToastProps) {
  /** Whether the toast is visible (defaults to true when `open` is omitted). */
  const isOpen = props.open !== false
  /** Auto-dismiss timeout in ms (0 disables auto-dismiss). */
  const duration = props.duration ?? 0
  /** Whether horizontal pointer swipe dismisses the toast (defaults to `true`). */
  const swipeEnabled = props.swipeToDismiss !== false
  /** Initial pointer X position recorded on swipe gesture start. */
  const swipeStartRef = useRef<number | null>(null)
  useEffect(
    () =>
      isOpen ? scheduleToastDismiss(duration, props.onDismiss, props.onOpenChange) : undefined,
    [isOpen, duration, props.onDismiss, props.onOpenChange]
  )
  if (!isOpen) return null
  /** Active toast visual variant. */
  const variant = props.variant ?? 'default'
  /** Active viewport anchor corner. */
  const position = props.position ?? 'bottom-right'
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="toast"
      data-variant={variant}
      data-position={position}
      data-swipe-dismiss={swipeEnabled ? 'true' : 'false'}
      onPointerDown={(event) => {
        swipeStartRef.current = swipeEnabled ? event.clientX : null
      }}
      onPointerUp={(event) => {
        const startX = swipeStartRef.current
        swipeStartRef.current = null
        finishToastSwipe(startX, event.clientX, swipeEnabled, props.onDismiss, props.onOpenChange)
      }}
      className={`fixed z-50 flex w-80 items-start gap-3 rounded-lg border p-3 shadow-lg ${POSITION_CLASSES[position]} ${VARIANT_CLASSES[variant]} ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        {props.title ? <div className="text-sm font-semibold">{props.title}</div> : null}
        {props.description ? <div className="text-xs opacity-90">{props.description}</div> : null}
      </div>
      {props.actionLabel ? (
        <Button size="xs" variant="outline" onClick={() => props.onAction?.()}>
          {props.actionLabel}
        </Button>
      ) : null}
      {props.dismissible !== false ? (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            props.onDismiss?.()
            props.onOpenChange?.(false)
          }}
          className="rounded-md p-0.5 opacity-70 hover:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}
