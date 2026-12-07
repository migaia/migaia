/**
 * Framework runtime shell sinks (`framework/shell/sinks.ts`): Zero-coupling bridge allowing
 * generated event chains to report unmatched errors and open modal dialogs WITHOUT `framework/`
 * importing `plugins/shell/`. Shell providers register into these slots.
 */
import { isAppError, reportError } from '../index.ts'

/** Minimal i18n translator/formatter contract accepted by `reportAppError`. */
export type IErrorLocalizer = {
  readonly t: (key: string, args?: Readonly<Record<string, unknown>>) => string
  readonly formatError?: (error: unknown) => string
}

/** Callback registered by a root shell error outlet provider to receive reported application errors. */
export type IAppErrorSink = (error: unknown) => void

/** Dialog request payload emitted by `{ dialog: '<id>', ... }` event-chain steps. */
export type IAppDialogRequest = {
  readonly dialog: string
  readonly args?: unknown
  readonly title?: string
  readonly message?: string
  readonly confirmLabel?: string
  readonly cancelLabel?: string
}

/** Async dialog handler registered by a root shell dialog host provider; cancel resolves `null`. */
export type IAppDialogSink = (request: IAppDialogRequest) => Promise<unknown | null>

/**
 * Observers of every unmatched application error (dev tools reporting preview problems). They do
 * not take part in handling: a mounted sink or the runtime fallback still receives the error.
 */
const errorObservers = new Set<IAppErrorSink>()

/** Registered error outlet sinks (insertion-ordered Set for safe StrictMode mount/unmount). */
const errorSinks = new Set<IAppErrorSink>()

/** Stack of registered dialog sinks (most recently mounted provider wins). */
const dialogSinks: IAppDialogSink[] = []

/**
 * Resolves a localized display message for `error` via `i18n` while preserving coded metadata and
 * `cause`.
 */
function localizeErrorPayload(error: unknown, i18n: IErrorLocalizer | undefined): unknown {
  if (i18n === undefined) return error
  if (isAppError(error)) {
    /** Translation resolved from the declared `messageKey` catalog entry, if present. */
    const byKey = i18n.t(error.messageKey, error.params)
    /** Fallback translation resolved by error code via `i18n.formatError`. */
    const byCode = byKey !== error.messageKey ? byKey : (i18n.formatError?.(error) ?? byKey)
    if (byCode === error.message) return error
    /**
     * Localized error object preserving native Error metadata, severity, report flag, and original
     * cause.
     */
    const localized = new Error(byCode, { cause: error })
    return Object.assign(localized, {
      source: error.source,
      code: error.code,
      messageKey: error.messageKey,
      severity: error.severity,
      report: error.report
    })
  }
  if (i18n.formatError === undefined) return error
  /** Localized string computed by `I18nRuntime.formatError`. */
  const formatted = i18n.formatError(error)
  if (error instanceof Error && formatted !== error.message) {
    /** Record view to preserve optional `source`, `code`, and `severity` fields. */
    const rec = error as unknown as Readonly<Record<string, unknown>>
    /** Localized Error clone preserving original `error` on `cause`. */
    const localized = new Error(formatted, { cause: error })
    return Object.assign(localized, {
      ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
      ...(typeof rec.code === 'string' ? { code: rec.code } : {}),
      ...(typeof rec.severity === 'string' ? { severity: rec.severity } : {})
    })
  }
  return error
}

/**
 * Registers a root error sink (called by `ShellErrorOutletProvider`). Returns an unsubscribe
 * callback that detaches only this sink.
 */
export function registerErrorSink(fn: IAppErrorSink): () => void {
  errorSinks.add(fn)
  return () => {
    errorSinks.delete(fn)
  }
}

/**
 * Registers an observer of every unmatched application error; it never changes where the error
 * goes. Returns a callback that detaches only this observer.
 */
export function observeAppErrors(fn: IAppErrorSink): () => void {
  errorObservers.add(fn)
  return () => {
    errorObservers.delete(fn)
  }
}

/**
 * Reports an unmatched application error to the registered shell error sink(s), resolving its
 * localized message via `i18n` when provided. Falls back to `reportError` if no sink is
 * registered.
 */
export function reportAppError(error: unknown, i18n?: IErrorLocalizer): void {
  /** Error payload with optional i18n message resolution applied. */
  const payload = localizeErrorPayload(error, i18n)
  for (const observer of errorObservers) {
    try {
      observer(payload)
    } catch {
      /* an observer never changes the report it watches */
    }
  }
  if (errorSinks.size === 0) {
    reportError(payload)
    return
  }
  for (const sink of errorSinks) {
    try {
      sink(payload)
    } catch {
      /* isolate sink failures from the event chain caller */
    }
  }
}

/**
 * Registers the active root dialog sink (called by `ShellDialogHostProvider`). Returns an
 * unsubscribe callback that removes this sink on unmount.
 */
export function registerDialogSink(fn: IAppDialogSink): () => void {
  dialogSinks.push(fn)
  return () => {
    const idx = dialogSinks.lastIndexOf(fn)
    if (idx >= 0) dialogSinks.splice(idx, 1)
  }
}

/**
 * Opens an application dialog via the registered shell dialog sink and awaits its result. Resolves
 * `null` when the user cancels or when no dialog sink is registered.
 */
export async function openAppDialog(request: IAppDialogRequest): Promise<unknown | null> {
  if (dialogSinks.length === 0) return null
  /** Active dialog sink at the top of the provider stack. */
  const activeSink = dialogSinks[dialogSinks.length - 1]
  return activeSink(request)
}
