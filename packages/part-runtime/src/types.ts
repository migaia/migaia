/**
 * Shared runtime data types (`@migaia/part-runtime`) owned at the bottom of the dependency graph so
 * `@migaia/part-host` can re-export them without circular dependencies.
 */
import type { IStatePatchOp } from './patch.ts'
import type { IStoreAction } from './store.ts'

/** Severity level declared on an application error code entry. */
export type IAppErrorSeverity = 'info' | 'warning' | 'error' | 'fatal'

/** Metadata declared for one application error code inside `defineErrors`. */
export type IErrorCodeSpec = {
  readonly message: string
  readonly severity: IAppErrorSeverity
  readonly report: boolean
}

/**
 * Field types a `defineModel` field may declare: the values the form runtime knows how to default,
 * parse and validate. `enum` holds one of the field's `options`, as text. Project checks reject any
 * other type.
 */
export const ModelFieldType = {
  string: 'string',
  enum: 'enum',
  number: 'number',
  boolean: 'boolean',
  date: 'date',
  array: 'array',
  object: 'object'
} as const

/** Field primitive/composite types supported by `defineModel`. */
export type IModelFieldType = keyof typeof ModelFieldType

/** Declarative field schema and validation rule inside `defineModel`. */
export type IModelFieldSpec = {
  readonly type: IModelFieldType
  readonly label?: string
  readonly default?: unknown
  readonly required?: boolean
  readonly minLength?: number
  readonly maxLength?: number
  readonly min?: number
  readonly max?: number
  readonly pattern?: string
  /** Values an `enum` field may hold; a form shows them as the items of a select. */
  readonly options?: readonly string[]
  /** Optional named field validator export `(value, values) => string | undefined`. */
  readonly validator?: string
  /** Optional named display formatter export `(value) => string`. */
  readonly format?: string
  /** Optional named input string parser export `(raw) => unknown`. */
  readonly parse?: string
  /** Optional custom validation error message. */
  readonly message?: string
}

/** Model config: declarative form/domain schema with validation, Standard Schema, and dependencies. */
export type IModelConfig = {
  readonly kind: 'model'
  readonly fields: Readonly<Record<string, IModelFieldSpec>>
  /**
   * Optional named form-level validator export `(values) => Readonly<Record<string, string>> |
   * undefined`.
   */
  readonly validate?: string
  /** Optional named Standard Schema v1 (`~standard`) export (or adapter-backed schema). */
  readonly schema?: string
  /** Explicit flag confirming `schema` implements Standard Schema v1 when constructed dynamically. */
  readonly standardSchema?: boolean
  /** Optional registered schema adapter plugin name when `schema` is non-Standard-Schema. */
  readonly adapter?: string
  /** Dependent field map: changing key triggers re-validation of listed dependent fields. */
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
}

/** Store handle an effect receives for one declared store. */
export type IStoreHandle<S> = {
  get(): S
  set(next: S): void
  update(change: (current: S) => S): void
  setField?(field: string, value: unknown): void
  patch?(ops: readonly IStatePatchOp[]): void
  dispatch?(action: IStoreAction): void
}
