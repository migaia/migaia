/** Canonical diagnostic messages for `@migaia/part-plugin-dom` coded errors (`part.dom`). */
export const domErrorText = {
  /** Message when a captured native browser error has no Error instance or is cross-origin. */
  nativeError: (summary: string): string => `Native browser error: ${summary}`,

  /** Message when opening a window or triggering a gated download is blocked. */
  windowBlocked: (reason: string): string => `Browser blocked action (${reason})`,

  /** Message when a window handle is not found in the active registry. */
  windowUnknown: (handle: string): string => `Unknown window handle "${handle}"`,

  /** Message when navigating a window whose handle has already been closed. */
  windowClosed: (handle: string): string => `Window handle "${handle}" is already closed`,

  /** Message when a window `to` or `href` target fails URL/path validation. */
  windowTargetInvalid: (target: string): string => `Invalid window navigation target "${target}"`,

  /** Message when writing to the browser clipboard fails or lacks permission. */
  clipboardWriteFailed: (reason: string): string => `Clipboard write failed: ${reason}`,

  /** Message when explicit `node.aria` tries to override a behavior-derived attribute. */
  ariaDerivedOverride: (nodeId: string, attr: string): string =>
    `node "${nodeId}": cannot override behavior-derived attribute "${attr}"`,

  /** Message when a `node.style` hook value does not match the part's declared hook type. */
  styleHookTypeInvalid: (nodeId: string, hook: string, expected: string, actual: string): string =>
    `node "${nodeId}": style hook "${hook}" expects type "${expected}", received "${actual}"`,

  /** Message when a layout region is placed into an incompatible, unknown, or duplicate slot. */
  layoutRegionSlotInvalid: (nodeId: string, reason: string): string =>
    `node "${nodeId}": invalid layout region placement (${reason})`
} as const
