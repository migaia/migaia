/**
 * Root Shell Error Outlet Provider (`plugins/shell/error-outlet-provider.tsx`, Shell R3 & R4):
 * Automatically wraps `<App />` via `plugins/shell/plugin.ts`, subscribes to `onRuntimeError`, and
 * renders deduplicated runtime/boundary errors as a configurable banner or toast overlay.
 */
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { onRuntimeError } from '@migaia/part-runtime'
import { registerErrorSink } from '@migaia/part-runtime/shell'
import { shellErrorOutlet, type ErrorOutletController, type ErrorSeverity } from './error-outlet.ts'

/** Visual layout variant for the global error outlet. */
export type IShellErrorVariant = 'toast' | 'banner'

/**
 * Props accepted by `ShellErrorOutletProvider` (configurable via `part.config.ts`
 * `pluginOptions.shell`).
 */
export type IShellErrorOutletProviderProps = {
  readonly errorTitle?: string
  readonly errorVariant?: IShellErrorVariant
  readonly errorEmptyText?: string
  readonly errorTestId?: string
  readonly controller?: ErrorOutletController
  readonly children?: ReactNode
}

/** Tailwind tone classes per error severity level. */
const SEVERITY_TONES: Readonly<Record<ErrorSeverity, string>> = {
  fatal: 'border-red-600/60 bg-red-950/15 text-red-700',
  error: 'border-destructive/50 bg-destructive/10 text-destructive',
  warn: 'border-amber-500/50 bg-amber-500/10 text-amber-800',
  info: 'border-blue-500/50 bg-blue-500/10 text-blue-800'
}

/** Container positioning classes for each `errorVariant`. */
const VARIANT_CLASSES: Readonly<Record<IShellErrorVariant, string>> = {
  toast: 'fixed bottom-4 right-4 z-40 w-full max-w-md space-y-2',
  banner: 'sticky top-0 z-40 w-full border-b bg-background/95 px-4 py-2 backdrop-blur space-y-2'
}

/**
 * Normalizes `AppError` `'warning'` severity to `ErrorOutletController`'s `'warn'` level while
 * keeping cause.
 */
function normalizeSinkError(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return error
  /** Record view over the reported error to inspect optional `severity`. */
  const rec = error as Readonly<Record<string, unknown>>
  if (rec.severity !== 'warning') return error
  /** Message text extracted from Error or plain object. */
  const message =
    error instanceof Error
      ? error.message
      : typeof rec.message === 'string'
        ? rec.message
        : String(error)
  /** Cloned Error preserving code, source, and cause with `'warn'` severity. */
  const wrapped = new Error(message, { cause: error })
  return Object.assign(wrapped, {
    ...(typeof rec.code === 'string' ? { code: rec.code } : {}),
    ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
    severity: 'warn' as const
  })
}

/**
 * Reports framework runtime errors and app sink errors into `controller`; returns the detach
 * cleanup.
 */
function attachErrorSources(controller: ErrorOutletController): () => void {
  /** Detach handle for framework runtime error listener. */
  const offRuntime = onRuntimeError((error) => controller.report(normalizeSinkError(error)))
  /** Detach handle for application error sink registered in `framework/shell/sinks.ts`. */
  const offAppSink = registerErrorSink((error) => controller.report(normalizeSinkError(error)))
  return () => detachAll(offRuntime, offAppSink)
}

/** Runs both detach handles. */
function detachAll(first: () => void, second: () => void): void {
  first()
  second()
}

/** Root provider rendering global error outlet notifications alongside app children. */
export function ShellErrorOutletProvider(props: IShellErrorOutletProviderProps) {
  /** Active error outlet controller (defaults to shared `shellErrorOutlet`). */
  const controller = props.controller ?? shellErrorOutlet
  /** Current reactive snapshot of deduplicated active entries and dropped count. */
  const snapshot = useSyncExternalStore(controller.subscribe, controller.get)
  /** Active presentation variant (`'toast'` default or `'banner'`). */
  const variant: IShellErrorVariant = props.errorVariant ?? 'toast'

  useEffect(() => attachErrorSources(controller), [controller])

  /** Rendered error rows constructed in a single O(n) pass. */
  const items: ReactNode[] = []
  for (const entry of snapshot.entries) {
    /** Severity styling class string for this error row. */
    const tone = SEVERITY_TONES[entry.severity]
    items.push(
      <li
        key={entry.id}
        data-error-id={entry.id}
        data-severity={entry.severity}
        className={`flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs shadow-sm bg-background ${tone}`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 font-medium">
            <span className="uppercase">{entry.severity}</span>
            <span className="font-mono">{entry.code}</span>
            {entry.count > 1 ? (
              <span
                data-repeat-count={entry.count}
                className="rounded bg-black/10 px-1.5 py-0.5 text-[10px]"
              >
                x{entry.count}
              </span>
            ) : null}
          </div>
          <div className="break-words">{entry.message}</div>
        </div>
        <button
          type="button"
          data-testid={`error-dismiss-${entry.id}`}
          data-error-dismiss={entry.id}
          onClick={() => controller.dismiss(entry.id)}
          className="shrink-0 rounded border border-current/30 px-2 py-0.5 text-[11px] hover:bg-black/5"
        >
          Dismiss
        </button>
      </li>
    )
  }

  /** True when the outlet holds at least one entry or dropped count. */
  const hasActivity = snapshot.entries.length > 0 || snapshot.droppedCount > 0
  /** Wrapper class applying variant layout only when active (keeps idle region non-intrusive). */
  const regionClass = hasActivity ? VARIANT_CLASSES[variant] : 'sr-only'

  return (
    <>
      {props.children}
      <section
        data-testid={props.errorTestId ?? 'error-outlet'}
        data-error-variant={variant}
        data-error-count={snapshot.entries.length}
        data-dropped-count={snapshot.droppedCount}
        role="region"
        aria-live="polite"
        className={regionClass}
      >
        {hasActivity ? (
          <div className="flex items-center justify-between gap-2 rounded-md border bg-background/95 px-3 py-1.5 text-xs shadow-sm">
            <div className="flex items-center gap-2 font-medium">
              <span>{props.errorTitle ?? 'Errors'}</span>
              {snapshot.droppedCount > 0 ? (
                <span data-testid="error-outlet-dropped" className="text-muted-foreground">
                  ({snapshot.droppedCount} dropped)
                </span>
              ) : null}
            </div>
            <button
              type="button"
              data-testid="error-outlet-clear"
              onClick={controller.clear}
              className="rounded border px-2 py-0.5 text-[11px] hover:bg-muted"
            >
              Clear
            </button>
          </div>
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-1.5">{items}</ul>
        ) : props.errorEmptyText ? (
          <div className="text-xs text-muted-foreground">{props.errorEmptyText}</div>
        ) : null}
      </section>
    </>
  )
}
