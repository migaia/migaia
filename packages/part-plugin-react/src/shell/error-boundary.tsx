/**
 * Node Error Boundary runtime component (`plugins/shell/error-boundary.tsx`, Shell R5): Emitted by
 * `plugins/shell/plugin.ts` for any node declaring a `boundary` layer. Catches child render errors
 * at the nearest boundary, reports each caught error to `errorOutlet` EXACTLY ONCE per catch, and
 * resets either on `resetKeys` change or on clicking Reset.
 */
import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react'
import { createShellError, ShellErrorCode } from '@migaia/part-runtime/shell'
import { errorOutlet, type ErrorOutletController } from './error-outlet.ts'

/** Props accepted by `ShellErrorBoundary`. */
export type IShellErrorBoundaryProps = {
  readonly boundaryId?: string
  readonly fallback?: string
  readonly fallbackTitle?: string
  readonly fallbackText?: string
  readonly resetLabel?: string
  readonly resetKeys?: readonly unknown[]
  readonly testId?: string
  readonly controller?: ErrorOutletController
  readonly onReset?: () => void
  readonly children?: ReactNode
}

/** Internal state of `ShellErrorBoundary`. */
type IShellErrorBoundaryState = {
  readonly error?: Error
  readonly resetKey: number
}

/** Returns true when two `resetKeys` tuples differ in length or any entry (`Object.is`) in O(k). */
function resetKeysChanged(
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined
): boolean {
  if (prev === next) return false
  if (prev === undefined || next === undefined) return true
  if (prev.length !== next.length) return true
  for (let i = 0; i < prev.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return true
  }
  return false
}

/**
 * React error boundary catching at the nearest node boundary, reporting once, and supporting
 * `resetKeys`.
 */
export class ShellErrorBoundary extends Component<
  IShellErrorBoundaryProps,
  IShellErrorBoundaryState
> {
  /**
   * Guards against duplicate reporting within one error cycle (e.g. React StrictMode
   * double-invocation).
   */
  #reportedInCycle = false

  /** Initializes clean boundary state with generation key `0`. */
  constructor(props: IShellErrorBoundaryProps) {
    super(props)
    this.state = { error: undefined, resetKey: 0 }
  }

  /** Captures child render throws into boundary fallback state. */
  static getDerivedStateFromError(error: Error): Partial<IShellErrorBoundaryState> {
    return { error }
  }

  /**
   * Reports each caught render error to `errorOutlet` exactly once per error cycle, preserving
   * original `cause`.
   */
  componentDidCatch(error: Error, _info: ErrorInfo): void {
    if (this.#reportedInCycle) return
    this.#reportedInCycle = true
    /** Coded shell boundary error preserving the original thrown error on `cause`. */
    const coded = createShellError(
      ShellErrorCode.BOUNDARY_CAUGHT,
      error.message || 'Component boundary caught an error',
      error
    )
    /** Target error outlet controller (defaults to shared `errorOutlet`). */
    const target = this.props.controller ?? errorOutlet
    target.push(coded)
  }

  /** Automatically resets captured error state whenever any `resetKeys` entry changes. */
  componentDidUpdate(prevProps: IShellErrorBoundaryProps): void {
    if (
      this.state.error !== undefined &&
      resetKeysChanged(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.#reportedInCycle = false
      this.setState({ error: undefined, resetKey: this.state.resetKey + 1 })
      this.props.onReset?.()
    }
  }

  /** Resets captured error state and increments `resetKey` to remount children cleanly. */
  handleReset = (): void => {
    this.#reportedInCycle = false
    this.setState({ error: undefined, resetKey: this.state.resetKey + 1 })
    this.props.onReset?.()
  }

  /** Renders either the resettable fallback UI or the wrapped node subtree. */
  render(): ReactNode {
    /**
     * Optional explicit `data-testid` override (defaults to `boundary-<boundaryId>` when
     * `boundaryId` is set).
     */
    const resolvedTestId =
      this.props.testId ?? (this.props.boundaryId ? `boundary-${this.props.boundaryId}` : undefined)
    if (this.state.error !== undefined) {
      return (
        <div
          data-testid={resolvedTestId}
          data-boundary-id={this.props.boundaryId}
          data-boundary-fallback={this.props.fallback}
          data-boundary-state="error"
          role="alert"
          className="space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          {this.props.fallbackTitle ? (
            <div className="font-semibold">{this.props.fallbackTitle}</div>
          ) : null}
          <div data-testid="boundary-fallback-text">
            {this.props.fallbackText ?? this.state.error.message}
          </div>
          <button
            type="button"
            data-testid="boundary-reset"
            onClick={this.handleReset}
            className="rounded border border-current/40 bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
          >
            {this.props.resetLabel ?? 'Reset'}
          </button>
        </div>
      )
    }

    return (
      <div
        data-testid={resolvedTestId}
        data-boundary-id={this.props.boundaryId}
        data-boundary-state="ok"
        style={{ display: 'contents' }}
      >
        <Fragment key={this.state.resetKey}>{this.props.children}</Fragment>
      </div>
    )
  }
}
