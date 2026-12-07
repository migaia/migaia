/**
 * Dev preview problem reporter (`@migaia/part-plugin-react/shell`): sends the problems a person
 * would see in the console to the dev server (`POST /__part/preview/problem`), where the agent
 * reads them. It watches uncaught errors, unhandled rejections, unmatched app errors (a failed
 * request in an event chain), runtime errors and render errors caught by a boundary. Codegen mounts
 * it only in dev builds; it never changes how the app handles an error.
 */
import { useEffect, type ReactNode } from 'react'
import { onRuntimeError } from '@migaia/part-runtime'
import { observeAppErrors } from '@migaia/part-runtime/shell'
import { errorOutlet } from './error-outlet.ts'

/** Channel a problem came through. */
export const PreviewProblemKind = {
  /** Uncaught error (`window` `error` event). */
  error: 'error',
  /** Promise rejected with no handler (`unhandledrejection`). */
  rejection: 'rejection',
  /** Unmatched application error of an event chain (`reportAppError`). */
  app: 'app',
  /** Runtime error report (`reportError`), such as an invalid persisted state. */
  runtime: 'runtime',
  /** Render error caught by an error boundary. */
  render: 'render'
} as const

export type PreviewProblemKind = keyof typeof PreviewProblemKind

/** One problem as sent to the dev server. */
export type IPreviewProblem = {
  readonly kind: PreviewProblemKind
  readonly message: string
  readonly name?: string
  readonly source?: string
  readonly code?: string
  readonly page: string
  readonly ts: number
}

/** Options of a reporter; the component passes the browser defaults. */
export type IPreviewProblemReporterOptions = {
  /** Event target raising `error` and `unhandledrejection` (the window). */
  readonly target: EventTarget
  /** Delivers one problem. */
  readonly send: (problem: IPreviewProblem) => void
  /** Path of the page shown when the problem happened. */
  readonly page: () => string
  /** Clock in epoch ms. */
  readonly now?: () => number
  /** Problems sent per window before the rest of a burst is dropped (default 20). */
  readonly maxPerWindow?: number
  /** Window of the burst cap in ms (default 5000). */
  readonly windowMs?: number
}

/** Default burst cap: problems per window. */
const DEFAULT_MAX_PER_WINDOW = 20
/** Default burst window in ms. */
const DEFAULT_WINDOW_MS = 5000
/** Endpoint of the dev server receiving problems. */
const PROBLEM_ENDPOINT = '/__part/preview/problem'

/** Problem fields read from an unknown thrown value. */
function problemFields(
  value: unknown
): Pick<IPreviewProblem, 'message' | 'name' | 'source' | 'code'> {
  if (value === null || typeof value !== 'object') return { message: String(value) }
  /** Record view of the value. */
  const rec = value as Readonly<Record<string, unknown>>
  return {
    message: typeof rec.message === 'string' ? rec.message : String(value),
    ...(typeof rec.name === 'string' ? { name: rec.name } : {}),
    ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
    ...(typeof rec.code === 'string' ? { code: rec.code } : {})
  }
}

/** Watches the preview's problem channels and sends each problem once. */
export class PreviewProblemReporter {
  /** Construction options. */
  readonly #options: IPreviewProblemReporterOptions
  /** Error objects already sent, so one error carried by two channels is sent once. */
  readonly #sent = new WeakSet<object>()
  /** Boundary entries already seen in the shell error outlet. */
  readonly #seenEntries = new Set<string>()
  /** Detach callbacks of the active subscriptions. */
  #detach: (() => void)[] = []
  /** Start of the current burst window. */
  #windowStart = 0
  /** Problems sent in the current burst window. */
  #inWindow = 0

  /** Creates a stopped reporter. */
  constructor(options: IPreviewProblemReporterOptions) {
    this.#options = options
  }

  /** Starts watching every channel. */
  start(): void {
    this.#options.target.addEventListener('error', this.#onError)
    this.#options.target.addEventListener('unhandledrejection', this.#onRejection)
    this.#detach = [
      observeAppErrors((error) => this.#report(PreviewProblemKind.app, error)),
      onRuntimeError((error) => this.#report(PreviewProblemKind.runtime, error)),
      errorOutlet.subscribe(() => this.#onOutletChange())
    ]
  }

  /** Stops watching; idempotent. */
  stop(): void {
    this.#options.target.removeEventListener('error', this.#onError)
    this.#options.target.removeEventListener('unhandledrejection', this.#onRejection)
    for (const off of this.#detach.splice(0)) off()
  }

  /** Uncaught error event. */
  #onError = (event: Event): void => {
    /** Error event fields. */
    const fields = event as Event & { readonly error?: unknown; readonly message?: string }
    this.#report(PreviewProblemKind.error, fields.error ?? fields.message)
  }

  /** Unhandled rejection event. */
  #onRejection = (event: Event): void => {
    this.#report(
      PreviewProblemKind.rejection,
      (event as Event & { readonly reason?: unknown }).reason
    )
  }

  /** Reports boundary errors newly added to the shell error outlet. */
  #onOutletChange(): void {
    // Bounded by the outlet's own entry cap.
    for (const entry of errorOutlet.get().entries) {
      if (this.#seenEntries.has(entry.id)) continue
      this.#seenEntries.add(entry.id)
      this.#report(PreviewProblemKind.render, entry.cause ?? entry)
    }
  }

  /** Sends `value` as a `kind` problem unless already sent or over the burst cap. */
  #report(kind: PreviewProblemKind, value: unknown): void {
    if (value !== null && typeof value === 'object') {
      if (this.#sent.has(value)) return
      this.#sent.add(value)
    }
    /** Current time. */
    const ts = (this.#options.now ?? Date.now)()
    if (ts - this.#windowStart >= (this.#options.windowMs ?? DEFAULT_WINDOW_MS)) {
      this.#windowStart = ts
      this.#inWindow = 0
    }
    if (this.#inWindow >= (this.#options.maxPerWindow ?? DEFAULT_MAX_PER_WINDOW)) return
    this.#inWindow += 1
    this.#options.send({ kind, ...problemFields(value), page: this.#options.page(), ts })
  }
}

/** Sends one problem to the dev server; delivery failures are dropped after one console note. */
class ProblemPoster {
  /** True once a delivery failed: the dev server has no problem endpoint, so sending stops. */
  #failed = false

  /** Posts `problem` to the dev server. */
  send = (problem: IPreviewProblem): void => {
    if (this.#failed || typeof fetch !== 'function') return
    void fetch(PROBLEM_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(problem),
      keepalive: true
    }).catch((cause: unknown) => this.#fail(cause))
  }

  /** Notes the first failure in the console and stops sending. */
  #fail(cause: unknown): void {
    if (this.#failed) return
    this.#failed = true
    console.warn(PROBLEM_ENDPOINT, cause)
  }
}

/** Props of `DevProblemReporter`. */
export type IDevProblemReporterProps = { readonly children?: ReactNode }

/** Path of the page the browser shows. */
function currentPath(): string {
  return window.location.pathname
}

/** Starts a browser reporter; returns the callback that stops it (the effect cleanup). */
function startBrowserReporter(): (() => void) | undefined {
  if (typeof window === 'undefined') return undefined
  /** Reporter of this mount. */
  const reporter = new PreviewProblemReporter({
    target: window,
    send: new ProblemPoster().send,
    page: currentPath
  })
  reporter.start()
  return () => reporter.stop()
}

/** Dev-only root wrapper running a `PreviewProblemReporter` while mounted. */
export function DevProblemReporter({ children }: IDevProblemReporterProps): ReactNode {
  useEffect(startBrowserReporter, [])
  return children
}
