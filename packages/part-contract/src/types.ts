/** Core plain-data shapes shared by catalog commands and OpenAPI/HTTP descriptor contracts. */

/** Any JSON value. */
export type IJsonValue =
  | string
  | number
  | boolean
  | null
  | readonly IJsonValue[]
  | { readonly [key: string]: IJsonValue }

/** Plain JSON object. */
export type IJsonObject = { readonly [key: string]: IJsonValue }

/** Minimal JSON Schema object subset emitted by `toCatalogSchema` and catalog command definitions. */
export type IJsonSchema = {
  readonly $schema?: string
  readonly type?: string | readonly string[]
  readonly const?: unknown
  readonly enum?: readonly unknown[]
  readonly properties?: Readonly<Record<string, IJsonSchema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean | IJsonSchema
  readonly items?: IJsonSchema
  readonly minItems?: number
  readonly maxItems?: number
  readonly minLength?: number
  readonly maxLength?: number
  readonly minimum?: number
  readonly maximum?: number
  readonly pattern?: string
  readonly format?: string
  readonly oneOf?: readonly IJsonSchema[]
  readonly anyOf?: readonly IJsonSchema[]
  readonly allOf?: readonly IJsonSchema[]
  readonly default?: unknown
  readonly title?: string
  readonly description?: string
  readonly 'x-secret'?: boolean
  readonly [key: string]: unknown
}

/** Severity level of a validation issue. */
export const IssueSeverity = {
  error: 'error',
  warning: 'warning',
  info: 'info'
} as const

/** One validation issue severity. */
export type IssueSeverity = keyof typeof IssueSeverity

/** Structured validation diagnostic emitted by schema or contract checks. */
export type IIssue = {
  readonly code: string
  readonly severity: IssueSeverity
  readonly path: string
  readonly message: string
  readonly messageKey?: string
  readonly messageArgs?: Readonly<Record<string, unknown>>
  readonly cause?: unknown
}

/** One RFC 6902 JSON Patch operation (`add`, `remove`, `replace`, `move`). */
export type IJsonPatchOperation =
  | { readonly op: 'add'; readonly path: string; readonly value: unknown }
  | { readonly op: 'remove'; readonly path: string }
  | { readonly op: 'replace'; readonly path: string; readonly value: unknown }
  | { readonly op: 'move'; readonly from: string; readonly path: string }

/** Minimal serializable catalog material or OpenAPI descriptor shape. */
export type IDescriptor = {
  readonly kind: string
  readonly id: string
  readonly title?: string
  readonly description?: string
  readonly category?: string
  readonly meta?: Readonly<Record<string, unknown>>
  readonly [key: string]: unknown
}
