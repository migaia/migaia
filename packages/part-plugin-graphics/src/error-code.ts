/** Stable error domain owned by this code table; it names the graphics parts. */
export const ERROR_SOURCE = 'part.graphics'

/** The single declaration site for `part.graphics` error codes. Code values are public API. */
export const PartGraphicsErrorCode = {
  /**
   * A shader failed to compile or link (the message carries the info log with line numbers), or a
   * `u_*` prop names a uniform the shader does not declare. Reported once; the node shows its error
   * state, or ignores the unknown uniform.
   */
  shaderFailed: 'GRAPHICS_SHADER_FAILED',
  /** The WebGL context was lost; the shader rebuilds its program when the context is restored. */
  contextLost: 'GRAPHICS_CONTEXT_LOST',
  /**
   * The browser gave no WebGL2 context for a shader canvas (no WebGL2 support, or the page reached
   * its context limit). Reported once; the node shows its error state until its fragment changes.
   */
  contextUnavailable: 'GRAPHICS_CONTEXT_UNAVAILABLE',
  /**
   * A `useCanvas` draw (or `useSceneFrame` render) threw. Reported once; animation stops until the
   * deps change.
   */
  drawFailed: 'GRAPHICS_DRAW_FAILED'
} as const

/** Value union of every `part.graphics` error code. */
export type IPartGraphicsErrorCode =
  (typeof PartGraphicsErrorCode)[keyof typeof PartGraphicsErrorCode]
