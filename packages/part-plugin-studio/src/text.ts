/** Canonical diagnostic text for `@migaia/part-plugin-studio` coded errors (`part.studio`). */
export const studioErrorText = {
  /** Message when an edit command submits an outdated `base` revision. */
  editConflict: (expected: number, actual: number): string =>
    `Edit revision conflict: expected base ${expected}, current revision is ${actual}`,

  /** Message when an edit tries to overwrite a behavior-derived read-only ARIA attribute. */
  ariaReadOnly: (nodeId: string, attr: string): string =>
    `Node "${nodeId}": behavior-derived ARIA attribute "${attr}" is read-only`,

  /** Message when a style hook value does not match its declared hook type. */
  styleTypeMismatch: (nodeId: string, prop: string, expected: string, actual: string): string =>
    `Node "${nodeId}": style "${prop}" expects ${expected}, received "${actual}"`,

  /** Message when flow layout receives a raw pixel spacing value instead of a theme token. */
  flowSpacingInvalid: (value: string): string =>
    `Flow layout spacing must use a theme spacing token, received "${value}"`,

  /** Message when a drop or structural operation targets a disallowed container or node. */
  structureInvalid: (reason: string): string => `Invalid structure operation: ${reason}`,

  /** Message when a node id cannot be located in the current page tree. */
  addressUnknown: (nodeId: string): string => `Node "${nodeId}" not found in page tree`
} as const
