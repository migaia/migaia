/** Stable error domain owned by this code table; it names the part editor app server. */
export const ERROR_SOURCE = 'part.editor'

/** The single declaration site for `part.editor` error codes. Code values are public API. */
export const PartEditorErrorCode = {
  /**
   * An org/tenant or project slug in an editor request is not a safe path segment (lowercase
   * letters, digits and hyphens). Thrown as `RangeError` before any file is touched; fix the slug.
   */
  invalidSlug: 'INVALID_SLUG',
  /**
   * The project directory resolved from the slugs falls outside the editor workspace root. Thrown
   * as `RangeError`; the request is rejected and nothing is read or written.
   */
  workspaceEscape: 'WORKSPACE_ESCAPE'
} as const

/** Value union of every `part.editor` error code. */
export type IPartEditorErrorCode = (typeof PartEditorErrorCode)[keyof typeof PartEditorErrorCode]

/**
 * Tags a native error with `part.editor` source and `code` without replacing it (type and stack
 * stay).
 */
export function tagEditorError<E extends Error>(error: E, code: IPartEditorErrorCode): E {
  Object.defineProperty(error, 'source', { value: ERROR_SOURCE, enumerable: true })
  Object.defineProperty(error, 'code', { value: code, enumerable: true })
  return error
}
