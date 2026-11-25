/** Stable error domain owned by this code table; it names the user-interface parts. */
export const ERROR_SOURCE = 'part.ui'

/** The single declaration site for `part.ui` error codes. Code values are public API. */
export const ShadcnErrorCode = {
  /**
   * `toast.show@1` waited five seconds after it was queued and no `toaster@1` with the target id
   * (the default notification area when `toaster` is left out) mounted in this module instance. The
   * effect rejects; place a `toaster@1` with that id at the page root.
   */
  toasterMissing: 'TOASTER_MISSING',
  /**
   * A second `toaster@1` with an id that is already mounted in this module instance mounted. It is
   * not thrown: the later one renders nothing and is reported, so a notification never shows twice.
   * Remove the duplicate notification area or give it another id.
   */
  toasterDuplicate: 'TOASTER_DUPLICATE',
  /**
   * `code-block-content@1` could not load shiki or highlight its code. It is not thrown: the code
   * renders as plain text and the failure is reported with the original error on `cause`.
   */
  highlightFailed: 'HIGHLIGHT_FAILED'
} as const

/** Value union of every `part.ui` error code. */
export type IShadcnErrorCode = (typeof ShadcnErrorCode)[keyof typeof ShadcnErrorCode]
