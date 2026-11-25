/**
 * Optional native `React.createContext` / `useContext` runtime
 * (`plugins/context-react/runtime.ts`). Enables third-party React interop when a context unit opts
 * into `emit: 'react-context'`.
 */
import { createContext, useContext, type Context } from 'react'

/** Registered error-domain name for the `context-react` plugin runtime. */
export const CONTEXT_REACT_ERROR_SOURCE = 'part.context.react' as const

/** Semantic error codes thrown by `context-react`. */
export const ContextReactErrorCode = {
  /** A consumer read a React context outside any matching Provider with no default value. */
  CONTEXT_MISSING: 'CONTEXT_MISSING'
} as const

/** Union of all `context-react` error codes. */
export type ContextReactErrorCode = keyof typeof ContextReactErrorCode

/** Coded error emitted by `context-react`. */
export type IContextReactError = Error & {
  readonly source: typeof CONTEXT_REACT_ERROR_SOURCE
  readonly code: ContextReactErrorCode
}

/** Native React Context handle exposing the underlying `Context` directly for third-party interop. */
export type IReactContextHandle<T> = {
  readonly name: string
  readonly Context: Context<T | undefined>
  readonly defaultValue: T | undefined
}

/** Creates a coded `part.context.react` error preserving optional `cause`. */
function createContextReactError(
  code: ContextReactErrorCode,
  message: string,
  cause?: unknown
): IContextReactError {
  /** Native Error carrying optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: CONTEXT_REACT_ERROR_SOURCE, code })
}

/** Creates a native React Context handle with optional default value and `displayName`. */
export function createReactContext<T>(name: string, defaultValue?: T): IReactContextHandle<T> {
  /** Underlying native React Context object accessible to third-party components. */
  const Context = createContext<T | undefined>(defaultValue)
  Context.displayName = name
  return { name, Context, defaultValue }
}

/** Reads the current value from a native React Context handle, throwing a coded error when missing. */
export function useReactContextValue<T>(handle: IReactContextHandle<T>): T {
  /** Current value provided by the nearest ancestor `handle.Context.Provider`. */
  const value = useContext(handle.Context)
  if (value === undefined) {
    if (handle.defaultValue !== undefined) return handle.defaultValue
    throw createContextReactError(
      ContextReactErrorCode.CONTEXT_MISSING,
      `context "${handle.name}" is missing an ancestor Provider`
    )
  }
  return value
}

/** Reads a single field from a native React Context handle via `useContext`. */
export function useReactContextField<
  T extends Readonly<Record<string, unknown>>,
  K extends keyof T
>(handle: IReactContextHandle<T>, field: K): T[K] {
  return useReactContextValue(handle)[field]
}
