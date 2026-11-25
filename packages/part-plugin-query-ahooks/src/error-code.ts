/** Error domain of the ahooks resource engine's failures (each engine adapter owns its domain). */
export const ERROR_SOURCE = 'part.query.ahooks'

/** Error codes the ahooks resource engine throws or reports. */
export const AhooksQueryErrorCode = {
  /**
   * Thrown by the engine factory when the page has no `document`: the engine renders ahooks
   * `useRequest` in a hidden React DOM root, so it runs only where React DOM can render. The
   * application installs the built-in engine (or another engine) for hosts without a page.
   */
  engineUnavailable: 'RESOURCE_ENGINE_UNAVAILABLE',
  /**
   * Reported (not thrown) when an entry's `ahooks` option block does not match the namespace
   * schema; the runtime fallback of the `query.engine-field` rule. The engine ignores the whole
   * block for that entry and reads it with the core fields only; the author fixes the block.
   */
  optionInvalid: 'ENGINE_OPTION_INVALID'
} as const

/** Value union of every `part.query.ahooks` code of this package. */
export type IAhooksQueryErrorCode = (typeof AhooksQueryErrorCode)[keyof typeof AhooksQueryErrorCode]
