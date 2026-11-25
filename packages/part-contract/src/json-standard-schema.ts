/** Standard Schema implementation whose single source is a JSON Schema literal. */
import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec'
import { JsonSchemaText } from './error-text.ts'
import { checkJsonValue } from './json-check.ts'
import type { IStandardSchemaInput } from './schema.ts'
import type { IJsonSchema } from './types.ts'

/** Vendor name reported by `~standard.vendor`. */
export const JSON_STANDARD_SCHEMA_VENDOR = 'migaia-part-contract'

/** Validates one value against a JSON Schema; the first mismatch becomes the only issue. */
function validateJson<T>(schema: IJsonSchema, value: unknown): StandardSchemaV1.Result<T> {
  /** First mismatch, if any. */
  const mismatch = checkJsonValue(schema, value)
  if (mismatch === undefined) return { value: value as T }
  return {
    issues: [
      {
        message: JsonSchemaText.mismatch(mismatch.path),
        path: mismatch.path === '' ? [] : mismatch.path.split('.')
      }
    ]
  }
}

/**
 * A Standard Schema built from a JSON Schema literal: `validate` runs `checkJsonValue` (first
 * mismatch only), and the JSON Schema extension returns the same literal for input and output, so
 * `toCatalogSchema` yields the constructor's schema. Instances are long-lived (module-level command
 * and data definitions).
 */
export class JsonStandardSchema<T = unknown> implements IStandardSchemaInput {
  /** Standard Schema properties with the JSON Schema converter. */
  readonly '~standard': StandardSchemaV1.Props<T, T> & {
    readonly jsonSchema: StandardJSONSchemaV1.Converter
  }

  /** Wraps the JSON Schema literal; the literal is kept by reference, never copied. */
  constructor(schema: IJsonSchema) {
    this['~standard'] = {
      version: 1,
      vendor: JSON_STANDARD_SCHEMA_VENDOR,
      validate: (value: unknown) => validateJson<T>(schema, value),
      jsonSchema: { input: () => schema, output: () => schema }
    }
  }
}
