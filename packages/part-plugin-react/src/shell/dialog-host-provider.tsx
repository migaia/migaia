/**
 * Root Shell Dialog Host Provider (`plugins/shell/dialog-host-provider.tsx`): Automatically wraps
 * `<App />` via `plugins/shell/plugin.ts`, rendering the active FIFO modal dialog from
 * `dialogQueue` with Escape-to-cancel and shadcn styling configurable via `part.config.ts`.
 */
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { registerDialogSink, type IAppDialogRequest } from '@migaia/part-runtime/shell'
import { shellDialogQueue, type DialogQueue } from './dialog-queue.ts'

/** Visual preset style for the root modal dialog panel. */
export type IShellDialogStyle = 'default' | 'compact' | 'card'

/**
 * Props accepted by `ShellDialogHostProvider` (configurable via `part.config.ts`
 * `pluginOptions.shell`).
 */
export type IShellDialogHostProviderProps = {
  readonly dialogStyle?: IShellDialogStyle
  readonly dialogPart?: string
  readonly dialogClassName?: string
  readonly dialogTestId?: string
  readonly queue?: DialogQueue
  readonly children?: ReactNode
}

/** Shadcn-aligned panel classes for each `dialogStyle` option. */
const PANEL_STYLES: Readonly<Record<IShellDialogStyle, string>> = {
  default: 'w-full max-w-md space-y-4 rounded-lg border bg-background p-5 shadow-lg',
  compact: 'w-full max-w-sm space-y-3 rounded-md border bg-background p-4 shadow-md',
  card: 'w-full max-w-lg space-y-4 rounded-xl border bg-card p-6 text-card-foreground shadow-xl'
}

/** Attaches a window `Escape` listener that cancels the active dialog on `queue`. */
class EscapeKeyWatcher {
  /** Target dialog queue cancelled when Escape is pressed. */
  readonly #queue: DialogQueue

  /** Begins listening for Escape key presses on `window`. */
  constructor(queue: DialogQueue) {
    this.#queue = queue
    if (typeof window !== 'undefined') window.addEventListener('keydown', this.#onKeyDown)
  }

  /** Cancels the active dialog when the Escape key is pressed. */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.#queue.cancel()
  }

  /** Detaches the window `keydown` listener on cleanup. */
  dispose = (): void => {
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this.#onKeyDown)
  }
}

/** Formats optional dialog body text from `request.message` or `request.args`. */
function formatDialogBody(request: IAppDialogRequest): string {
  if (request.message !== undefined) return request.message
  if (request.args === undefined) return ''
  return typeof request.args === 'string' ? request.args : JSON.stringify(request.args)
}

/**
 * Opens one dialog request on `queue`, resolving to `request.args ?? true` on confirm or `null` on
 * cancel.
 */
async function openQueuedDialog(
  queue: DialogQueue,
  request: IAppDialogRequest
): Promise<unknown | null> {
  /** User confirmation outcome from FIFO `DialogQueue`. */
  const confirmed = await queue.open({
    id: request.dialog,
    title: request.title ?? request.dialog,
    body: formatDialogBody(request),
    confirmLabel: request.confirmLabel,
    cancelLabel: request.cancelLabel
  })
  return confirmed ? (request.args ?? true) : null
}

/** Routes app dialog requests into `queue`; returns the unregister cleanup. */
function registerQueueSink(queue: DialogQueue): () => void {
  return registerDialogSink((request) => openQueuedDialog(queue, request))
}

/**
 * Root provider rendering the active FIFO modal dialog from `shellDialogQueue` alongside app
 * children.
 */
export function ShellDialogHostProvider(props: IShellDialogHostProviderProps) {
  /** Active dialog queue instance (defaults to shared `shellDialogQueue`). */
  const queue = props.queue ?? shellDialogQueue
  /** Reactive snapshot of the active dialog and queue depth. */
  const snapshot = useSyncExternalStore(queue.subscribe, queue.get)
  /** Active dialog descriptor when the queue is non-empty. */
  const active = snapshot.active
  /** Configured dialog surface preset. */
  const stylePreset: IShellDialogStyle = props.dialogStyle ?? 'default'

  useEffect(() => registerQueueSink(queue), [queue])

  useEffect(() => {
    if (active === undefined) return
    /** Active Escape-key listener scoped to this mounted dialog. */
    const watcher = new EscapeKeyWatcher(queue)
    return watcher.dispose
  }, [active, queue])

  /** Unique heading id linking `aria-labelledby` to the active dialog title. */
  const titleId = active !== undefined ? `shell-dialog-title-${active.id}` : undefined

  return (
    <>
      {props.children}
      {active !== undefined ? (
        <div
          className={
            props.dialogClassName ??
            'fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4'
          }
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid={props.dialogTestId ?? 'dialog-host'}
            data-dialog-id={active.id}
            data-dialog-style={stylePreset}
            data-dialog-part={props.dialogPart}
            data-pending-count={snapshot.pendingCount}
            className={PANEL_STYLES[stylePreset]}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={titleId} data-testid="dialog-title" className="text-base font-semibold">
                {active.title}
              </h2>
              {/* The count only tells that more dialogs wait behind this one. */}
              {snapshot.queueLength > 1 ? (
                <span
                  data-testid="dialog-queue-badge"
                  data-queue-length={snapshot.queueLength}
                  className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                >
                  {snapshot.queueLength}
                </span>
              ) : null}
            </div>
            <div data-testid="dialog-body" className="text-sm text-muted-foreground">
              {active.body}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="dialog-cancel"
                onClick={queue.cancel}
                className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                {active.cancelLabel}
              </button>
              <button
                type="button"
                data-testid="dialog-confirm"
                onClick={queue.confirm}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
              >
                {active.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
