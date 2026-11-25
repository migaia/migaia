/** Stable error domain owned by `@migaia/part-runtime`. */
import { attachErrorIdentity } from '@migaia/utils/error'

export const ERROR_SOURCE = 'part.runtime'

/** Error codes thrown or reported by the framework-neutral generated-app runtime. */
export const PartRuntimeErrorCode = {
  /** An XHR request returned a non-2xx HTTP status or network error. */
  xhrFailed: 'XHR_FAILED',
  /** An XHR request was aborted via AbortSignal. */
  xhrAborted: 'XHR_ABORTED',
  /** A WebSocket or SSE subscription stream encountered an error. */
  streamFailed: 'STREAM_FAILED',
  /** A `Store` persistence read or write failed (corrupt JSON or quota exceeded). */
  persistFailed: 'PERSIST_FAILED'
} as const

/** Value union of every `part.runtime` error code. */
export type IPartRuntimeErrorCode = (typeof PartRuntimeErrorCode)[keyof typeof PartRuntimeErrorCode]

/** Creates a coded runtime error tagged through `@migaia/utils/error`'s `attachErrorIdentity`. */
export function createPartRuntimeError(
  code: IPartRuntimeErrorCode,
  message: string,
  cause?: unknown
): Error & { readonly source: typeof ERROR_SOURCE; readonly code: IPartRuntimeErrorCode } {
  /** Base native Error preserving optional cause chain. */
  const error = new Error(message, cause === undefined ? undefined : { cause })
  attachErrorIdentity(error, { source: ERROR_SOURCE, code })
  return error as Error & {
    readonly source: typeof ERROR_SOURCE
    readonly code: IPartRuntimeErrorCode
  }
}
