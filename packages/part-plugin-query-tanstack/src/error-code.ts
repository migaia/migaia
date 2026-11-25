/** Stable error domain owned by this code table; it names the TanStack query engine adapter. */
export const ERROR_SOURCE = 'part.query.tanstack'

/**
 * The single declaration site of this package's `part.query.tanstack` error codes. Code values are
 * public API.
 */
export const PartQueryErrorCode = {
  /**
   * A field of the engine namespace block (`query.tanstack` on a resource binding, resource or
   * write) is not in the namespace schema, or its literal value does not match it. This is the
   * runtime fallback of the `query.engine-field` rule: the engine reports it once per entry or
   * write and ignores the field, so the read or write still runs. Fix the metadata the rule flags.
   */
  engineOptionInvalid: 'ENGINE_OPTION_INVALID',
  /**
   * `queryClientOf` or `tanstackProvider` received a plugin that `tanstackQuery` did not create, so
   * there is no client to return. Thrown as a `TypeError`; pass the plugin object returned by
   * `tanstackQuery(options)`.
   */
  pluginUnknown: 'PLUGIN_UNKNOWN'
} as const

/** Value union of this package's `part.query.tanstack` error codes. */
export type IPartQueryErrorCode = (typeof PartQueryErrorCode)[keyof typeof PartQueryErrorCode]
