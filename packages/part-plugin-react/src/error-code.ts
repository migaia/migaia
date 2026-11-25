/** Stable error domain owned by this code table; it names the part React renderer. */
export const ERROR_SOURCE = 'part.react'

/** The single declaration site for `part.react` error codes. Code values are public API. */
export const PartReactErrorCode = {
  /**
   * A rendered part has no `react` implementation in the catalog. The node renders empty; bind the
   * part with `bindReactComponent` and add the binding to a plugin's `implementations`.
   */
  bindingMissing: 'BINDING_MISSING',
  /**
   * A bound component with the default `element: 'ref'` never passed an element to its `ref` by the
   * first layout effect after mounting (for example a wrapper that does not forward `ref`).
   * Reported once per mount with the node address and part id, never thrown; the node gets no
   * element-dependent behaviour (modifiers, measuring, `data-part-address`) in that mount. Forward
   * `ref` from the component, or bind with `element: 'query'`.
   */
  elementMissing: 'PART_ELEMENT_MISSING',
  /**
   * A plugin loaded from `remote:modules` contributed root providers (`reactProviders`). Only
   * plugins the application assembles may wrap the render root, because a provider sees every part
   * below it. Reported once per provider, never thrown; the provider is left out of the root and
   * the rest of the root renders. Move the provider into an application plugin.
   */
  providerForbidden: 'PROVIDER_FORBIDDEN',
  /** A node component threw while rendering; only that node is replaced by an empty placeholder. */
  renderFailed: 'RENDER_FAILED',
  /**
   * A declared `boundary` failed again after automatic resets `BOUNDARY_RESET_LIMIT` times within
   * `BOUNDARY_RESET_WINDOW_MS`. Reported once, never thrown; the boundary stops answering `resetOn`
   * and keeps its fallback. A manual `part.boundary.reset@1` re-arms it; fix the failing subtree or
   * the `resetOn` values that keep resetting it.
   */
  boundaryResetLoop: 'BOUNDARY_RESET_LOOP',
  /**
   * The fallback fragment of a declared `boundary` failed to render. Reported once, never thrown;
   * the plugin `errorFallback` (or nothing) is shown instead, and the fragment's own failure is on
   * `cause`. Fix the fallback fragment.
   */
  boundaryFallbackFailed: 'BOUNDARY_FALLBACK_FAILED'
} as const

/** Value union of every `part.react` error code. */
export type IPartReactErrorCode = (typeof PartReactErrorCode)[keyof typeof PartReactErrorCode]
