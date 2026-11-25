/** Error domain of the ahooks hook adapter (each part plugin adapter owns its domain). */
export const ERROR_SOURCE = 'part.hooks.ahooks'

/** Error codes the ahooks hook adapter throws; the host wraps them in `HOOK_FAILED` (`cause`). */
export const AhooksHooksErrorCode = {
  /**
   * Thrown while rendering a hook whose derive-id argument (`transformer` of
   * `ahooks.eventTarget@1`, `shouldUpdate` of `ahooks.scroll@1` and `ahooks.previous@1`) names no
   * available derive, for example a typo or a derive whose plugin was removed. The host reports it
   * as `HOOK_FAILED` and the node fails like any part render failure; the author fixes the id or
   * installs the derive.
   */
  deriveUnknown: 'DERIVE_UNKNOWN',
  /**
   * Thrown while rendering a hook whose derive-id argument names an `async` derive: ahooks calls
   * these functions synchronously (in event handlers or during render), so only a synchronous
   * derive can answer. The host reports it as `HOOK_FAILED`; the author points the argument at a
   * synchronous derive.
   */
  deriveAsync: 'DERIVE_ASYNC',
  /**
   * Thrown by the `set` action of `ahooks.reactive@1` when `path` contains a prototype-chain key
   * (`__proto__`, `prototype`, `constructor`) or a segment that is neither a string nor a finite
   * number. The action rejects before mutating any property so `Object.prototype` stays intact; the
   * caller must pass safe own-property path segments.
   */
  reactivePathInvalid: 'REACTIVE_PATH_INVALID'
} as const

/** Value union of every `part.hooks.ahooks` code of this package. */
export type IAhooksHooksErrorCode = (typeof AhooksHooksErrorCode)[keyof typeof AhooksHooksErrorCode]
