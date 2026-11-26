/** Canonical error messages for `part.contract` coded errors. */
export const PartContractErrorText = {
  /** Message for `DESCRIPTOR_INVALID`. */
  descriptorInvalid: (detail: string): string => `invalid descriptor: ${detail}`,
  /** A schema yields no JSON Schema. */
  schemaNotSerializable: 'schema cannot be converted to JSON Schema and no jsonSchema was given',
  /** A schema transforms its value. */
  schemaTransforms: 'schema input and output differ; argument schemas must not transform',
  /** A value failed argument validation. */
  argsInvalid: 'arguments failed schema validation'
} as const

/** Validation messages emitted by `JsonStandardSchema`. */
export const JsonSchemaText = {
  /** First JSON Schema validation mismatch at `path`. */
  mismatch: (path: string): string =>
    path === '' ? 'value does not match schema' : `value at "${path}" does not match schema`
} as const
