/** Stable error domain owned by this code table; it names the editor and workshop interface. */
export const ERROR_SOURCE = 'part.workbench'

/** The single declaration site for `part.workbench` error codes. Code values are public API. */
export const PartWorkbenchErrorCode = {
  /**
   * A command call or a byte fetch through the command transport got no decodable answer: network
   * failure, a non-JSON answer, a 5xx without an error body, or a 404 without a body (the session
   * ended). The original error is on `cause`. The caller shows "result unknown", never resends by
   * itself and re-reads what the command invalidates; a new user action is a new dispatch.
   */
  commandFailed: 'WORKBENCH_COMMAND_FAILED',
  /**
   * The catalog service answered with a coded refusal. The server's `source`, `code`, `message`,
   * field path and issues are deserialized onto `cause` without rewriting its stack; the interface
   * branches on `cause.code`.
   */
  commandRejected: 'WORKBENCH_COMMAND_REJECTED',
  /**
   * The caller aborted the call (navigation, scope switch, plugin release). Attached to the native
   * `AbortError` (`DOMException`), whose type is kept; `cause` is the signal's reason.
   */
  commandAborted: 'WORKBENCH_COMMAND_ABORTED',
  /**
   * The call ran past its deadline (read, write or `material.create` deadline of the plugin
   * options). Attached to the native `TimeoutError` (`DOMException`); the late answer is dropped.
   */
  commandTimeout: 'WORKBENCH_COMMAND_TIMEOUT'
} as const

/** Value union of every `part.workbench` error code. */
export type IPartWorkbenchErrorCode =
  (typeof PartWorkbenchErrorCode)[keyof typeof PartWorkbenchErrorCode]
