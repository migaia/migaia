/**
 * The `defineXXX` contract layer (`@migaia/part-host` / `@migaia/part-contract` equivalent in POC).
 * Every file under `project/<org>/<name>/<kind>/` (or `plugins/<name>/parts/`) default-exports one
 * of these configs; named exports are the materials referenced by name.
 *
 * All `defineXXX` functions are marked side-effect free so production bundles tree-shake them out.
 */
import type {
  IAppErrorRaiseOptions,
  IAppErrorSeverity,
  IChunkScheduleMode,
  IErrorCodeSpec,
  IErrorRaiser,
  IModelConfig,
  IModelFieldSpec,
  IModelFieldType,
  IPaginateConfig,
  IResourceOpContext,
  ISnapshotProgress,
  IStatePatchOp,
  IStoreAction,
  IStoreHandle
} from '@migaia/part-runtime'

export type {
  IAppErrorRaiseOptions,
  IAppErrorSeverity,
  IChunkScheduleMode,
  IErrorCodeSpec,
  IErrorRaiser,
  IModelConfig,
  IModelFieldSpec,
  IModelFieldType,
  IPaginateConfig,
  IResourceOpContext,
  IStatePatchOp,
  IStoreAction,
  IStoreHandle
}

/** Value types a part prop can declare (used by the editor to offer matching bindings). */
export type IPropType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'columns'
  | 'resource'
  | 'any'

/** A prop declaration: a type name, or a type with a fixed option list. */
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

/** One DataTable column (the `columns` prop type). */
export type IColumn = {
  readonly field: string
  readonly header: string
  /** Text · money · badge · date · button · custom (uses `cell` part). */
  readonly format?: 'text' | 'money' | 'badge' | 'date' | 'button' | 'custom'
  readonly align?: 'left' | 'right' | 'center'
  readonly label?: string
  readonly action?: string
  /** Cell part id when rendering with a `role: 'cell'` part. */
  readonly cell?: string
  /** Extra JSON-literal props forwarded to the cell part. */
  readonly cellProps?: Readonly<Record<string, unknown>>
  /** Inline node subtree rendered per row; props may bind `{ "$item": "<field>" | true }`. */
  readonly template?: IColumnTemplateNode
}

/** Props passed to every `role: 'cell'` component (and generated template cell). */
export type ICellRenderProps<P = Readonly<Record<string, unknown>>> = {
  readonly value: unknown
  readonly row: Readonly<Record<string, unknown>>
  readonly column: IColumn
  readonly currency?: string
  readonly onAction?: (detail: { action: string; id: unknown }) => void
} & P

/** Framework-neutral component type of a custom or template cell renderer. */
export type ICellComponent = (props: ICellRenderProps<any>) => unknown

/** Optional request progress state exposed on a resource snapshot while active. */
export type IResourceProgress = ISnapshotProgress

/** A resource read snapshot, preserving original Error objects and optional request progress. */
export type IResourceSnapshot<T = unknown> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: Error
  readonly progress?: IResourceProgress
}

/**
 * Store config: built-in store (`initial`), emitted library store (`emit`), or directly bound
 * external store object (`source` exporting `{ getState, setState, subscribe }`).
 */
export type IStoreConfig = {
  readonly kind: 'store'
  /** Exported initial state value (required for built-in stores; omitted when `source` is used). */
  readonly initial?: string
  /**
   * Store lifetime scope (`app` singleton, `page` per mount, `section` per provider, `part` per
   * node).
   */
  readonly scope?: 'app' | 'page' | 'section' | 'part'
  /** Optional Web Storage persistence settings. */
  readonly persist?: { readonly storage: 'local' | 'session'; readonly version: number }
  /** Optional target library plugin identifier for emitting native third-party store code. */
  readonly emit?: string
  /**
   * Optional named export providing `{ getState, setState, subscribe }` bound directly without
   * `Store`.
   */
  readonly source?: string
  /**
   * Optional named pure reducer export `(state, action) => nextState` enabling `dispatch` (State
   * R3).
   */
  readonly reducer?: string
  /** Optional action-type -> allowed payload key names validated in dev on `dispatch` (State R3). */
  readonly actions?: Readonly<Record<string, readonly string[]>>
}

/** Derive cache settings (`key` selector/template and `ttl` in milliseconds, State R7). */
export type IDeriveCacheConfig = {
  readonly key?: string
  readonly ttl?: number
}

/** Chunked scheduling strategy for heavy derives and effects (State R17). */
export type IDeriveScheduleConfig = {
  readonly mode: IChunkScheduleMode
  readonly chunk?: number
}

/**
 * Derive config: pure memoized, incremental, scheduled, or async cached projection computed from
 * declared stores (State R7/R17).
 */
export type IDeriveConfig = {
  readonly kind: 'derive'
  readonly reads: readonly string[]
  readonly compute: string
  /** Optional cache settings (`key`, `ttl` ms) for memoizing expensive or parameterized derives. */
  readonly cache?: IDeriveCacheConfig
  /** When true, `compute(deps, { signal, params })` returns a Promise aborted on superseded runs. */
  readonly async?: boolean
  /**
   * When true, `compute(inputs, prevResult, changedKeys)` updates incrementally preserving
   * untouched identity (State R17).
   */
  readonly incremental?: boolean
  /** Optional chunked scheduling strategy (`idle` | `transition`) aborting stale runs (State R17). */
  readonly schedule?: IDeriveScheduleConfig
}

/**
 * Resource config: async read/write operations using the active replaceable `http` Feature (State
 * R8/R16).
 */
export type IResourceConfig = {
  readonly kind: 'resource'
  readonly operations: Readonly<Record<string, string>>
  /** Operations that are reads (bindable as snapshots); the rest are commands/writes. */
  readonly reads?: readonly string[]
  /** Reads each command refetches after it succeeds. */
  readonly invalidates?: Readonly<Record<string, readonly string[]>>
  /** Cache tags attached to each read operation for cross-resource invalidation. */
  readonly tags?: Readonly<Record<string, readonly string[]>>
  /** Cache tags invalidated across all resources when a write operation succeeds. */
  readonly invalidatesTags?: Readonly<Record<string, readonly string[]>>
  /** Optional resource engine plugin name (e.g. `'tanstack'`, `'ahooks'`, `'query-mini'`). */
  readonly emit?: string
  /** Optional pagination settings (`defaultSize`, `resetPageOn` store fields, State R16). */
  readonly paginate?: IPaginateConfig
}

/** Effect config: event handler with declared store/resource/feature/error/schedule contracts. */
export type IEffectConfig = {
  readonly kind: 'effect'
  readonly run: string
  readonly reads: readonly string[]
  readonly writes: readonly string[]
  readonly resources: readonly string[]
  readonly features?: readonly string[]
  /** Optional list of declared application error codes this effect may raise (D12 / core R14). */
  readonly raises?: readonly string[]
  /** Optional chunked scheduling strategy (`idle` | `transition`) for heavy effects (State R17). */
  readonly schedule?: IDeriveScheduleConfig
}

/** Errors config: application error code catalog (`errors/<id>.ts`). */
export type IErrorsConfig = {
  readonly kind: 'errors'
  readonly source: string
  readonly codes: Readonly<Record<string, IErrorCodeSpec>>
}

/** Context config: named values backed by store fields with pluggable emitter support. */
export type IContextConfig = {
  readonly kind: 'context'
  readonly fields: Readonly<Record<string, { readonly store: string; readonly select: string }>>
  /** Optional context implementation plugin name (omitted = default store-backed per-field context). */
  readonly emit?: string
}

/** Hook config: declares a React/canvas hook usable in a node's `hooks` layer. */
export type IHookConfig = {
  readonly kind: 'hook'
  readonly use: string
  readonly args?: Readonly<Record<string, IPropSpec>>
  readonly result?: Readonly<Record<string, IPropSpec>>
}

/**
 * Helper config: declares a pure helper module (`helpers/<id>.ts`) visible to scanner, graph, and
 * check.
 */
export type IHelperConfig = {
  readonly kind: 'helper'
  /** Optional list of exported pure helper names; when omitted all named exports are declared. */
  readonly exports?: readonly string[]
}

/** Messages config: i18n message catalog namespace (`messages/<ns>.ts`). */
export type IMessagesConfig = {
  readonly kind: 'messages'
  readonly defaultLocale: string
  /** Exported object `{ [locale]: { [key]: string } }`. */
  readonly catalogs: string
}

/** Named content slot specification inside `defineLayout` (Browser R5). */
export type ILayoutSlotSpec = {
  readonly required?: boolean
  readonly description?: string
}

/**
 * Layout config: reusable page layout shell unit (`layouts/<id>.tsx` or `layouts/<id>/index.tsx`,
 * Browser R5).
 */
export type ILayoutConfig = {
  readonly kind: 'layout'
  /** Exported React component rendering the layout shell. */
  readonly component: string
  /** Declared layout slots (`['header', 'main']` or keyed slot specs). */
  readonly slots?: readonly string[] | Readonly<Record<string, ILayoutSlotSpec>>
  /** Optional typed props accepted by the layout component. */
  readonly props?: Readonly<Record<string, IPropSpec>>
}

/** Part config: plain React component (plugin material, domain widget, layout, or custom cell). */
export type IPartConfig = {
  readonly kind: 'part'
  readonly component: string
  /** Optional explicit library namespace (e.g. `shadcn`, `studio`, `layout`). */
  readonly library?: string
  readonly props: Readonly<Record<string, IPropSpec>>
  readonly events: readonly string[]
  /** Optional role: `'cell'` marks a DataTable custom cell renderer. */
  readonly role?: 'cell'
  /** True when the part renders `children` (the editor allows dropping into it). */
  readonly container?: boolean
  /**
   * `attrs`: dev `data-node` / `data-part` markers go on the part root through `attrs` instead of a
   * wrapper `<div>` (table rows, cells and other elements whose parent constrains its children).
   */
  readonly marker?: 'wrapper' | 'attrs'
  /** `free`: children are placed at x/y (snapped to the editor grid) instead of flowing. */
  readonly layout?: 'flow' | 'free'
  /** When true, generated node wrappers use `forwardRef` and pass `ref` through. */
  readonly forwardRef?: boolean
  /** Optional typed style hooks (mapped to CSS custom properties `--<hook>`). */
  readonly styleHooks?: Readonly<Record<string, 'color' | 'length' | 'token' | 'number' | 'string'>>
}

/** Optional per-project configuration exported from `part.config.ts`. */
export type IProjectConfig = {
  /** Registered plugin names (e.g. `'shadcn'`) or relative paths (e.g. `'../../plugins/shadcn'`). */
  readonly plugins?: readonly string[]
  /** Active `http` Feature implementation name (validated against registered `httpFeatures`). */
  readonly http?: string
  /** Active SPA router engine name (validated against registered `routerEmitters`). */
  readonly router?: string
  /**
   * Optional declared library namespaces (`string[]`) or alias-to-path map (`Record<string,
   * string>`).
   */
  readonly libraries?: readonly string[] | Readonly<Record<string, string>>
  /** Optional per-plugin configuration objects keyed by plugin name (e.g. `pluginOptions.shell`). */
  readonly pluginOptions?: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}

/** Any unit config. */
export type IConfig =
  | IStoreConfig
  | IDeriveConfig
  | IResourceConfig
  | IEffectConfig
  | IErrorsConfig
  | IContextConfig
  | IModelConfig
  | IHookConfig
  | IHelperConfig
  | IMessagesConfig
  | ILayoutConfig
  | IPartConfig

/** Declares a store unit (`stores/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineStore(config: Omit<IStoreConfig, 'kind'>): IStoreConfig {
  return { kind: 'store', ...config }
}

/** Declares a derive unit (`derives/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineDerive(config: Omit<IDeriveConfig, 'kind'>): IDeriveConfig {
  return { kind: 'derive', ...config }
}

/** Declares a resource unit (`resources/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineResource(config: Omit<IResourceConfig, 'kind'>): IResourceConfig {
  return { kind: 'resource', ...config }
}

/** Declares an effect unit (`effects/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineEffect(
  config: Omit<IEffectConfig, 'kind' | 'reads' | 'writes' | 'resources'> &
    Partial<Pick<IEffectConfig, 'reads' | 'writes' | 'resources'>>
): IEffectConfig {
  return { kind: 'effect', reads: [], writes: [], resources: [], ...config }
}

/** Declares an application error code catalog (`errors/<id>.ts`, D12 / core R14). */
/* #__NO_SIDE_EFFECTS__ */
export function defineErrors(config: Omit<IErrorsConfig, 'kind'>): IErrorsConfig {
  return { kind: 'errors', ...config }
}

/** Declares a context unit (`contexts/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineContext(config: Omit<IContextConfig, 'kind'>): IContextConfig {
  return { kind: 'context', ...config }
}

/** Declares a model unit (`models/<id>.ts`, State R10). */
/* #__NO_SIDE_EFFECTS__ */
export function defineModel(config: Omit<IModelConfig, 'kind'>): IModelConfig {
  return { kind: 'model', ...config }
}

/** Declares a hook unit (`hooks/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineHook(config: Omit<IHookConfig, 'kind'>): IHookConfig {
  return { kind: 'hook', ...config }
}

/** Declares a pure helper unit (`helpers/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineHelper(config: Omit<IHelperConfig, 'kind'> = {}): IHelperConfig {
  return { kind: 'helper', ...config }
}

/** Declares an i18n message catalog (`messages/<ns>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineMessages(config: Omit<IMessagesConfig, 'kind'>): IMessagesConfig {
  return { kind: 'messages', ...config }
}

/** Declares a layout shell unit (`layouts/<id>.tsx` or `layouts/<id>/index.tsx`, Browser R5). */
/* #__NO_SIDE_EFFECTS__ */
export function defineLayout(config: Omit<ILayoutConfig, 'kind'>): ILayoutConfig {
  return { kind: 'layout', ...config }
}

/** Declares a part unit (`parts/<id>/index.tsx` or `plugins/<name>/parts/<id>/index.tsx`). */
/* #__NO_SIDE_EFFECTS__ */
export function definePart(
  config: Omit<IPartConfig, 'kind' | 'events'> & Partial<Pick<IPartConfig, 'events'>>
): IPartConfig {
  return { kind: 'part', events: [], ...config }
}

/** Declares per-project configuration in `part.config.ts`. */
/* #__NO_SIDE_EFFECTS__ */
export function defineProjectConfig(config: IProjectConfig): IProjectConfig {
  return config
}

/** What an effect run receives: event detail/args, declared stores/resources, and `raise`. */
export type IEffectContext = {
  readonly detail: unknown
  readonly stores: Readonly<Record<string, IStoreHandle<any>>>
  readonly resources: Readonly<
    Record<string, Readonly<Record<string, (args?: any) => Promise<any>>>>
  >
  readonly raise: IErrorRaiser<string>
}

/**
 * Root props every part accepts: generated code passes `aria`/`data` as `attrs`, `style` as
 * `style`, and utility classes as `className`.
 */
export type IRootProps = {
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly style?: Readonly<Record<string, string | number | undefined>>
  readonly className?: string
}
