/**
 * Codegen unit contract layer (`@migaia/part-host/codegen`): Defines all framework-agnostic unit
 * configs (`store`, `derive`, `resource`, `effect`, `context`, `hook`, `hoc`, `messages`, `part`)
 * and plugin registration (`ICodegenPlugin`) supporting multi-library namespaced parts (`shadcn:*`,
 * `antd:*`, `formily:*`, `antv:*`, `element:*`, `chart:echarts`, `chart:lightweight`, `chart:vega`,
 * `chart:recharts`, `graphics:*`, `layout:*`, `studio:*`).
 */

/** Value types a part prop can declare. */
export type IPropType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'columns'
  | 'resource'
  | 'any'

/** Prop declaration: a type name, or a type with fixed options. */
export type IPropSpec =
  | IPropType
  | { readonly type: IPropType; readonly options?: readonly string[] }

/**
 * One node inside a DataTable column template subtree; props may bind `{ "$item": "<field>" | true
 * }`.
 */
export type IColumnTemplateNode = {
  readonly id: string
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly on?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly style?: Readonly<Record<string, string | number>>
  readonly context?: string
  readonly children?: readonly IColumnTemplateNode[]
}

/** One DataTable column declaration. */
export type IColumn = {
  readonly field: string
  readonly header: string
  readonly format?: 'text' | 'money' | 'badge' | 'date' | 'button' | 'custom'
  readonly align?: 'left' | 'right' | 'center'
  readonly label?: string
  readonly action?: string
  readonly cell?: string
  readonly cellProps?: Readonly<Record<string, unknown>>
  readonly template?: IColumnTemplateNode
}

/** Built-in interchangeable store engine names. */
export type IStoreEngineName = 'builtin' | 'zustand' | 'jotai'

/** Built-in interchangeable resource/query engine names. */
export type IResourceEngineName = 'builtin' | 'tanstack' | 'ahooks'

/** Store config: built-in or external engine (Zustand/Jotai/custom), scopes, persistence. */
export type IStoreCodegenConfig = {
  readonly kind: 'store'
  readonly initial: string
  readonly scope?: 'app' | 'page' | 'section' | 'part'
  readonly persist?: { readonly storage: 'local' | 'session'; readonly version: number }
  readonly engine?: IStoreEngineName | (string & {})
}

/** Derive config: pure memoized projection computed from declared stores. */
export type IDeriveCodegenConfig = {
  readonly kind: 'derive'
  readonly reads: readonly string[]
  readonly compute: string
}

/**
 * Resource config: fetch/XHR operations, parallel query groups, WS/SSE streams, query engine
 * adapter.
 */
export type IResourceCodegenConfig = {
  readonly kind: 'resource'
  readonly operations: Readonly<Record<string, string>>
  readonly reads?: readonly string[]
  /**
   * Named parallel multi-query groups (`groupName -> read operation names`) for `useQueries` /
   * parallel `useRequest`.
   */
  readonly queries?: Readonly<Record<string, readonly string[]>>
  readonly invalidates?: Readonly<Record<string, readonly string[]>>
  readonly transport?: 'fetch' | 'xhr'
  readonly streams?: Readonly<Record<string, { readonly kind: 'ws' | 'sse'; readonly url: string }>>
  readonly engine?: IResourceEngineName
}

/** Effect config: event handler with declared store/resource/feature contracts. */
export type IEffectCodegenConfig = {
  readonly kind: 'effect'
  readonly run: string
  readonly reads: readonly string[]
  readonly writes: readonly string[]
  readonly resources: readonly string[]
  readonly features?: readonly string[]
}

/** Context config: compile-time resolved store field or dynamic React Context. */
export type IContextCodegenConfig = {
  readonly kind: 'context'
  readonly fields: Readonly<Record<string, { readonly store: string; readonly select: string }>>
  readonly dynamic?: boolean
}

/** Hook config: declares a hook usable in a node's `hooks` layer (`useCanvas`, ahooks, custom). */
export type IHookCodegenConfig = {
  readonly kind: 'hook'
  readonly use: string
  readonly args?: Readonly<Record<string, IPropSpec>>
  readonly result?: Readonly<Record<string, IPropSpec>>
}

/** Custom HOC config (`memo` and `forwardRef` are built into the target). */
export type IHocCodegenConfig = {
  readonly kind: 'hoc'
  readonly wrap: string
}

/** Messages config: i18n message catalog namespace. */
export type IMessagesCodegenConfig = {
  readonly kind: 'messages'
  readonly defaultLocale: string
  readonly catalogs: string
}

/**
 * Part config: UI-library-agnostic component descriptor (shadcn, antd, formily, antv, element,
 * chart, graphics, layout, studio).
 */
export type IPartCodegenConfig = {
  readonly kind: 'part'
  readonly component: string
  /**
   * Optional explicit library namespace (e.g. `shadcn`, `antd`, `formily`, `antv`, `element`,
   * `chart`, `graphics`, `layout`, `studio`).
   */
  readonly library?: string
  readonly props: Readonly<Record<string, IPropSpec>>
  readonly events: readonly string[]
  readonly role?: 'cell'
  readonly container?: boolean
  readonly layout?: 'flow' | 'free'
  readonly forwardRef?: boolean
  readonly hocs?: readonly string[]
  readonly styleHooks?: Readonly<Record<string, 'color' | 'length' | 'token' | 'number' | 'string'>>
}

/** Declarative validation rules for a metadata form field. */
export type ICodegenFormFieldRules = {
  readonly required?: boolean | string
  readonly minLength?: number | { readonly value: number; readonly message?: string }
  readonly maxLength?: number | { readonly value: number; readonly message?: string }
  readonly min?: number | { readonly value: number; readonly message?: string }
  readonly max?: number | { readonly value: number; readonly message?: string }
  readonly pattern?: string | { readonly value: string; readonly message?: string }
  readonly matchField?: string | { readonly field: string; readonly message?: string }
}

/** Declarative visibility condition for a conditional metadata form field. */
export type ICodegenFormFieldWhen = {
  readonly field: string
  readonly equals?: unknown
  readonly notEquals?: unknown
  readonly truthy?: boolean
}

/** One field declaration inside a metadata form or `defineForm` unit. */
export type ICodegenFormField = {
  readonly name: string
  readonly label?: string
  readonly defaultValue?: unknown
  readonly when?: ICodegenFormFieldWhen
  readonly rules?: ICodegenFormFieldRules
}

/** Form config: reusable dynamic form & validation unit (`forms/<id>.ts`). */
export type IFormCodegenConfig = {
  readonly kind: 'form'
  readonly fields: readonly ICodegenFormField[]
  readonly store?: string
  readonly onSubmit?: string
  readonly validate?: string
}

/** Any codegen unit configuration. */
export type ICodegenUnitConfig =
  | IStoreCodegenConfig
  | IDeriveCodegenConfig
  | IResourceCodegenConfig
  | IEffectCodegenConfig
  | IContextCodegenConfig
  | IHookCodegenConfig
  | IHocCodegenConfig
  | IMessagesCodegenConfig
  | IFormCodegenConfig
  | IPartCodegenConfig

/**
 * Built-in unit registered by a codegen plugin (supports per-library subpath imports for
 * tree-shaking).
 */
export type IPluginUnitDefinition = {
  /**
   * Namespaced id such as `shadcn:button`, `chart:echarts`, `chart:lightweight`, `graphics:shader`,
   * `antd:table`, `formily:field`, `antv:graph`, `element:button`.
   */
  readonly id: string
  readonly kind: ICodegenUnitConfig['kind']
  /**
   * Package or subpath specifier imported by generated code (e.g.
   * `@migaia/part-plugin-chart/echarts`).
   */
  readonly moduleSpecifier: string
  readonly config: ICodegenUnitConfig
}

/** Declares a codegen store. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenStore(config: Omit<IStoreCodegenConfig, 'kind'>): IStoreCodegenConfig {
  return { kind: 'store', ...config }
}

/** Declares a codegen derive. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenDerive(
  config: Omit<IDeriveCodegenConfig, 'kind'>
): IDeriveCodegenConfig {
  return { kind: 'derive', ...config }
}

/** Declares a codegen resource. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenResource(
  config: Omit<IResourceCodegenConfig, 'kind'>
): IResourceCodegenConfig {
  return { kind: 'resource', ...config }
}

/** Declares a codegen effect. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenEffect(
  config: Omit<IEffectCodegenConfig, 'kind' | 'reads' | 'writes' | 'resources'> &
    Partial<Pick<IEffectCodegenConfig, 'reads' | 'writes' | 'resources'>>
): IEffectCodegenConfig {
  return { kind: 'effect', reads: [], writes: [], resources: [], ...config }
}

/** Declares a codegen context. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenContext(
  config: Omit<IContextCodegenConfig, 'kind'>
): IContextCodegenConfig {
  return { kind: 'context', ...config }
}

/** Declares a codegen hook. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenHook(config: Omit<IHookCodegenConfig, 'kind'>): IHookCodegenConfig {
  return { kind: 'hook', ...config }
}

/** Declares a codegen HOC. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenHoc(config: Omit<IHocCodegenConfig, 'kind'>): IHocCodegenConfig {
  return { kind: 'hoc', ...config }
}

/** Declares a codegen i18n message catalog. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenMessages(
  config: Omit<IMessagesCodegenConfig, 'kind'>
): IMessagesCodegenConfig {
  return { kind: 'messages', ...config }
}

/** Declares a reusable codegen form unit (`forms/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenForm(config: Omit<IFormCodegenConfig, 'kind'>): IFormCodegenConfig {
  return { kind: 'form', ...config }
}

/** Declares a codegen part. */
/* #__NO_SIDE_EFFECTS__ */
export function defineCodegenPart(
  config: Omit<IPartCodegenConfig, 'kind' | 'events'> & Partial<Pick<IPartCodegenConfig, 'events'>>
): IPartCodegenConfig {
  return { kind: 'part', events: [], ...config }
}
