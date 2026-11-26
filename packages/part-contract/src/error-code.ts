/** Stable error domain owned by this code table; it names the part contract, not a package path. */
export const ERROR_SOURCE = 'part.contract'

/**
 * The single declaration site for `part.contract` error codes. The pair `(source, code)` identifies
 * an error; throw sites use these constants. Code values are public API.
 */
export const PartContractErrorCode = {
  /**
   * A descriptor field is invalid: an id without `@major`, a meta key without a namespace, or an
   * unsupported descriptor kind. Fix the definition.
   */
  descriptorInvalid: 'DESCRIPTOR_INVALID',
  /**
   * No JSON Schema can be produced for a schema: it has no `~standard.jsonSchema`, its `input()`
   * conversion throws, and no explicit JSON Schema was supplied. Supply one or use a supporting
   * library.
   */
  schemaNotSerializable: 'SCHEMA_NOT_SERIALIZABLE',
  /**
   * A schema transforms its value: input and output JSON Schemas differ or `output()` throws.
   * Command arguments must validate without transformation; remove transform or coerce steps.
   */
  schemaTransforms: 'SCHEMA_TRANSFORMS',
  /** Argument validation failed; the validator's issue list is on `cause`. Correct the arguments. */
  argsInvalid: 'ARGS_INVALID'
} as const

/** Value union of every `part.contract` error code. */
export type IPartContractErrorCode =
  (typeof PartContractErrorCode)[keyof typeof PartContractErrorCode]
