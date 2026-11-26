/**
 * Browser native error capturer (`native-errors.ts`): Captures `window` `error` and
 * `unhandledrejection` events, deduplicates already-reported error objects in O(1) via `WeakSet`,
 * wraps non-object throws or cross-origin script errors in `DomErrorCode.NATIVE_ERROR`, and
 * forwards to the shell error sink.
 */
import { onRuntimeError } from '@migaia/part-runtime'
import { reportAppError } from '@migaia/part-runtime/shell'
import { createDomError, DomErrorCode } from './error-code.ts'
import { domErrorText } from './text.ts'

/** Options configuring `NativeErrorCapturer` and `attachNativeErrorCapture`. */
export type INativeErrorCaptureOptions = {
  /** Custom target event emitter (defaults to `window`). */
  readonly target?: EventTarget
  /** Custom error sink receiving captured errors (defaults to `reportAppError`). */
  readonly report?: (error: unknown) => void
  /** When true, prevents default browser logging on handled rejection/error events. */
  readonly preventDefault?: boolean
}

/** Shared O(1) deduplication set tracking Error/object values already reported to the error outlet. */
const reportedObjects = new WeakSet<object>()

/** Records an error object as already reported so native capture will not report it a second time. */
export function markNativeErrorReported(error: unknown): void {
  if (typeof error === 'object' && error !== null) {
    reportedObjects.add(error)
  }
}

/** Normalizes a browser `ErrorEvent` payload into an Error or coded `NATIVE_ERROR`. */
function normalizeErrorEvent(event: Event): {
  readonly payload: unknown
  readonly rawObject: object | undefined
} {
  /** Event cast to `ErrorEvent` to inspect `.error` and `.message`. */
  const errEvent = event as ErrorEvent
  /** Underlying thrown value carried by `ErrorEvent.error`, if available. */
  const raw = errEvent.error
  if (raw instanceof Error) {
    return { payload: raw, rawObject: raw }
  }
  if (typeof raw === 'object' && raw !== null) {
    return {
      payload: createDomError(
        DomErrorCode.NATIVE_ERROR,
        domErrorText.nativeError(errEvent.message || 'Unknown error'),
        raw,
        { nativeSource: 'error' }
      ),
      rawObject: raw
    }
  }
  /** Fallback summary text when `.error` is a primitive or absent (cross-origin script error). */
  const summary =
    raw !== undefined && raw !== null
      ? String(raw)
      : errEvent.message && errEvent.message.length > 0
        ? errEvent.message
        : 'Script error'
  return {
    payload: createDomError(
      DomErrorCode.NATIVE_ERROR,
      domErrorText.nativeError(summary),
      raw !== undefined ? raw : event,
      { nativeSource: 'error' }
    ),
    rawObject: undefined
  }
}

/** Normalizes a browser `PromiseRejectionEvent` reason into an Error or coded `NATIVE_ERROR`. */
function normalizeRejectionEvent(event: Event): {
  readonly payload: unknown
  readonly rawObject: object | undefined
} {
  /** Rejection reason carried on `PromiseRejectionEvent.reason`. */
  const reason = (event as PromiseRejectionEvent).reason
  if (reason instanceof Error) {
    return { payload: reason, rawObject: reason }
  }
  if (typeof reason === 'object' && reason !== null) {
    return {
      payload: createDomError(
        DomErrorCode.NATIVE_ERROR,
        domErrorText.nativeError('Unhandled promise rejection'),
        reason,
        { nativeSource: 'unhandledrejection' }
      ),
      rawObject: reason
    }
  }
  return {
    payload: createDomError(
      DomErrorCode.NATIVE_ERROR,
      domErrorText.nativeError(String(reason)),
      reason,
      { nativeSource: 'unhandledrejection' }
    ),
    rawObject: undefined
  }
}

/** Captures browser `error` and `unhandledrejection` events and forwards each unique error once. */
export class NativeErrorCapturer {
  /** EventTarget monitored for `error` and `unhandledrejection` events. */
  readonly #target: EventTarget | undefined
  /** Error sink receiving normalized native errors. */
  readonly #report: (error: unknown) => void
  /** Whether to call `event.preventDefault()` on captured native events. */
  readonly #preventDefault: boolean
  /** Local deduplication set for this capturer instance in addition to `reportedObjects`. */
  readonly #seen = new WeakSet<object>()
  /** Unsubscribe handle for runtime error tracking. */
  readonly #offRuntime: () => void
  /** True while event listeners are attached. */
  #active = false

  /** Attaches native browser error listeners immediately. */
  constructor(options: INativeErrorCaptureOptions = {}) {
    this.#target = options.target ?? (typeof window !== 'undefined' ? window : undefined)
    this.#report = options.report ?? reportAppError
    this.#preventDefault = options.preventDefault ?? false
    this.#offRuntime = onRuntimeError(this.#onRuntimeReported)
    if (this.#target !== undefined) {
      this.#target.addEventListener('error', this.#onError)
      this.#target.addEventListener('unhandledrejection', this.#onRejection)
      this.#active = true
    }
  }

  /** Marks errors reported by runtime chains so native handlers never report them twice. */
  #onRuntimeReported = (error: unknown): void => {
    markNativeErrorReported(error)
    if (typeof error === 'object' && error !== null) {
      this.#seen.add(error)
    }
  }

  /** Reports a normalized payload once per unique object identity. */
  #emitOnce(payload: unknown, rawObject: object | undefined): void {
    if (rawObject !== undefined) {
      if (this.#seen.has(rawObject) || reportedObjects.has(rawObject)) return
      this.#seen.add(rawObject)
      reportedObjects.add(rawObject)
    }
    if (typeof payload === 'object' && payload !== null) {
      this.#seen.add(payload)
      reportedObjects.add(payload)
    }
    this.#report(payload)
  }

  /** Handles `window` `error` events. */
  #onError = (event: Event): void => {
    if (this.#preventDefault && event.cancelable) event.preventDefault()
    const { payload, rawObject } = normalizeErrorEvent(event)
    this.#emitOnce(payload, rawObject)
  }

  /** Handles `window` `unhandledrejection` events. */
  #onRejection = (event: Event): void => {
    if (this.#preventDefault && event.cancelable) event.preventDefault()
    const { payload, rawObject } = normalizeRejectionEvent(event)
    this.#emitOnce(payload, rawObject)
  }

  /** Detaches all native error listeners and runtime deduplication hooks. */
  dispose = (): void => {
    this.#offRuntime()
    if (!this.#active) return
    this.#active = false
    if (this.#target !== undefined) {
      this.#target.removeEventListener('error', this.#onError)
      this.#target.removeEventListener('unhandledrejection', this.#onRejection)
    }
  }
}

/** Attaches native browser error capture (`error` + `unhandledrejection`) and returns a disposer. */
export function attachNativeErrorCapture(options?: INativeErrorCaptureOptions): () => void {
  return new NativeErrorCapturer(options).dispose
}
