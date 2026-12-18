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
  IModelConfig as IRuntimeModelConfig,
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
  IModelFieldSpec,
  IModelFieldType,
  IPaginateConfig,
  IResourceOpContext,
  IStatePatchOp,
  IStoreAction,
  IStoreHandle
}

import type { IResourceOpKind } from './graph-types.ts'
import type { IPartPreviewSpec } from './part-display.ts'

export {
  DEFAULT_UI_LOCALE,
  extractUnitDescription,
  extractUnitTitle,
  normalizeLocaleTag,
  normalizeUiLocale,
  resolveLocalizedExampleProps,
  resolveLocalizedExampleValue,
  resolveLocalizedText,
  resolvePartDisplayInfo,
  type IPartDisplayInput,
  type IPartEditorDisplayMeta,
  type IPartMessageCatalogs,
  type IPartPreviewChild,
  type IPartPreviewElement,
  type IPartPreviewParent,
  type IPartPreviewSpec,
  type IResolvedPartDisplayInfo,
  type IUiLocale
} from './part-display.ts'

/** Plain string, `$t` message key reference, or locale-keyed dictionary (`{ zh, en }`). */
export type ILocalizedText = string | { readonly $t: string } | Readonly<Record<string, string>>

/**
 * Optional localized human-facing title and description shared by material unit configs (`store`,
 * `derive`, `resource`, `effect`, `model`, `context`).
 */
export type IMaterialDisplayMeta = {
  /** Optional localized human title shown in Console, Editor, graph, and CLI/MCP outputs. */
  readonly title?: ILocalizedText
  /** Optional localized human description shown in Console Materials and Project Map inspector. */
  readonly description?: ILocalizedText
}

/**
 * Model config with optional localized display metadata (`title`, `description`) alongside the
 * runtime field and validation schema from `@migaia/part-runtime`.
 */
export type IModelConfig = IRuntimeModelConfig & IMaterialDisplayMeta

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

/** A prop declaration: primitive type, enum, model ref, arrayOf, object shape, or documented `any`. */
export type IPropSpec =
  | IPropType
  | {
      readonly type: IPropType
      readonly options?: readonly string[]
      readonly optionLabels?: Readonly<Record<string, ILocalizedText>>
      readonly reason?: string
      /** Rules unit (`<plugin>:<id>`) whose values an object prop has when no node binds others. */
      readonly rules?: string
    }
  | {
      readonly type: 'enum'
      readonly options: readonly string[]
      readonly optionLabels?: Readonly<Record<string, ILocalizedText>>
    }
  | { readonly type: 'model'; readonly model: string }
  | { readonly type: 'arrayOf'; readonly item: IPropSpec }
  | { readonly type: 'shape'; readonly fields: Readonly<Record<string, IPropSpec>> }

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
export type IStoreConfig = IMaterialDisplayMeta & {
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
  /** Optional named pure reducer export `(state, action) => nextState` enabling `dispatch`. */
  readonly reducer?: string
  /** Optional action-type -> allowed payload key names validated in dev on `dispatch`. */
  readonly actions?: Readonly<Record<string, readonly string[]>>
}

/** Derive cache settings (`key` selector/template and `ttl` in milliseconds). */
export type IDeriveCacheConfig = {
  readonly key?: string
  readonly ttl?: number
}

/** Chunked scheduling strategy for heavy derives and effects. */
export type IDeriveScheduleConfig = {
  readonly mode: IChunkScheduleMode
  readonly chunk?: number
}

/**
 * Derive config: pure memoized, incremental, scheduled, or async cached projection computed from
 * declared stores.
 */
export type IDeriveConfig = IMaterialDisplayMeta & {
  readonly kind: 'derive'
  readonly reads: readonly string[]
  readonly compute: string
  /** Optional cache settings (`key`, `ttl` ms) for memoizing expensive or parameterized derives. */
  readonly cache?: IDeriveCacheConfig
  /** When true, `compute(deps, { signal, params })` returns a Promise aborted on superseded runs. */
  readonly async?: boolean
  /**
   * When true, `compute(inputs, prevResult, changedKeys)` updates incrementally preserving
   * untouched identity.
   */
  readonly incremental?: boolean
  /** Optional chunked scheduling strategy (`idle` | `transition`) aborting stale runs. */
  readonly schedule?: IDeriveScheduleConfig
}

/** Declared input/output model or schema references for one resource operation. */
export type IResourceOpIo = {
  /** Model id (`models/<id>.ts`) or Standard Schema export name for operation input. */
  readonly input?: string
  /** Model id (`models/<id>.ts`) or Standard Schema export name for operation output. */
  readonly output?: string
  /** Application error codes this operation may map failures onto. */
  readonly errors?: readonly string[]
}

/** Built-in stream folds; any other `fold` value names an exported fold function. */
export const StreamFold = {
  /** Data is the latest event's payload. */
  replace: 'replace',
  /** Data is the newest `maxItems` events, oldest first. */
  append: 'append'
} as const

/**
 * Transports of a stream operation. `sse` (the default) only receives; `websocket` also sends, so a
 * WebSocket stream is callable from steps and effects.
 */
export const StreamTransport = {
  /** Server-sent events over HTTP. */
  sse: 'sse',
  /** WebSocket; receives and sends messages. */
  websocket: 'websocket'
} as const

/** Transport name of a stream operation. */
export type StreamTransport = keyof typeof StreamTransport

/** Reconnect settings of a stream operation; each field may be left out. */
export type IResourceStreamRetry = {
  /** First wait in milliseconds (runtime default 1000), doubled per consecutive failure. */
  readonly initialMs?: number
  /** Longest wait in milliseconds (runtime default 30000). */
  readonly maxMs?: number
  /** Consecutive failed connections before the stream stops; unlimited when left out. */
  readonly maxAttempts?: number
}

/**
 * One stream operation: a server-sent event feed folded into a snapshot. The operation's export
 * builds the request; `fold` is `'replace'`, `'append'` (with required `maxItems`) or the name of a
 * fold function exported by the same module.
 */
export type IResourceStreamConfig = {
  /** Name of the event data type exported by the module; `unknown` when left out. */
  readonly payload?: string
  /** How events become data: `replace`, `append` or an exported fold function name. */
  readonly fold: string
  /** Newest events kept by `append`; a positive integer, required for `append`. */
  readonly maxItems?: number
  /** `json` (default) parses event data; `text` keeps it as a string. */
  readonly parse?: 'json' | 'text'
  /** Event types accepted; only `message` when left out. */
  readonly events?: readonly string[]
  /** Tags invalidated when real events arrive and after each reopen. */
  readonly invalidatesTags?: readonly string[]
  /** Reconnect settings. */
  readonly retry?: IResourceStreamRetry
  /** `sse` (default) or `websocket`. */
  readonly transport?: StreamTransport
  /** WebSocket sub-protocols; WebSocket streams only. */
  readonly protocols?: readonly string[]
  /**
   * Name of the message type a WebSocket stream sends, exported by the module; `unknown` when left
   * out.
   */
  readonly send?: string
}

/**
 * HTTP request of an operation the editor writes: the method, the address (`:name` segments are
 * filled from the call's parameters) and the parameters a call passes. The operation's function is
 * generated from it.
 */
export type IResourceRequestSpec = {
  readonly method: string
  readonly path: string
  readonly params?: readonly string[]
}

/** Resource config: async read/write operations using the active replaceable `http` Feature. */
export type IResourceConfig = IMaterialDisplayMeta & {
  readonly kind: 'resource'
  readonly operations: Readonly<Record<string, string>>
  /** Declared input/output contracts keyed by operation name. */
  readonly io?: Readonly<Record<string, IResourceOpIo>>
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
  /** Optional pagination settings (`defaultSize`, `resetPageOn` store fields). */
  readonly paginate?: IPaginateConfig
  /** Stream operations keyed by operation name; they are neither reads nor writes. */
  readonly streams?: Readonly<Record<string, IResourceStreamConfig>>
  /** Requests the editor wrote, keyed by operation; each operation's function is generated from it. */
  readonly requests?: Readonly<Record<string, IResourceRequestSpec>>
}

/**
 * True when `op` is declared under `streams`. Type generation, the React target and query engine
 * plugins use it to keep stream operations out of reads, writes and effect contexts.
 */
export function isStreamOp(config: IResourceConfig, op: string): boolean {
  return config.streams !== undefined && Object.hasOwn(config.streams, op)
}

/** Transport of stream `stream`, `sse` when left out. */
export function streamTransportOf(stream: IResourceStreamConfig): StreamTransport {
  return stream.transport ?? StreamTransport.sse
}

/**
 * True when `op` is a WebSocket stream: the only stream operation steps and effects may call, which
 * sends one message.
 */
export function isSendStreamOp(config: IResourceConfig, op: string): boolean {
  return (
    isStreamOp(config, op) &&
    streamTransportOf((config.streams as Record<string, IResourceStreamConfig>)[op]) ===
      StreamTransport.websocket
  )
}

/**
 * Kind of operation `op`: `stream` under `streams`, `read` in `readOps` (the resource's declared
 * reads, as a set so a caller visiting every operation stays linear), `write` otherwise. The graph
 * and the agent contract both report it.
 */
export function resourceOpKind(
  config: IResourceConfig,
  op: string,
  readOps: ReadonlySet<string>
): IResourceOpKind {
  if (isStreamOp(config, op)) return 'stream'
  return readOps.has(op) ? 'read' : 'write'
}

/** Effect config: event handler with declared store/resource/feature/error/schedule contracts. */
export type IEffectConfig = IMaterialDisplayMeta & {
  readonly kind: 'effect'
  readonly run: string
  readonly reads: readonly string[]
  readonly writes: readonly string[]
  readonly resources: readonly string[]
  readonly features?: readonly string[]
  /** Optional declared input model id or type name for `ctx.detail`. */
  readonly input?: string
  /** Optional declared result model id or type name returned by this effect. */
  readonly result?: string
  /** Optional list of declared application error codes this effect may raise. */
  readonly raises?: readonly string[]
  /** Optional chunked scheduling strategy (`idle` | `transition`) for heavy effects. */
  readonly schedule?: IDeriveScheduleConfig
}

/** Errors config: application error code catalog (`errors/<id>.ts`). */
export type IErrorsConfig = {
  readonly kind: 'errors'
  readonly source: string
  readonly codes: Readonly<Record<string, IErrorCodeSpec>>
}

/** Context config: named values backed by store fields with pluggable emitter support. */
export type IContextConfig = IMaterialDisplayMeta & {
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
  /**
   * Major version of the hook's `args` structure; 1 when left out. Raise it when old hook entries
   * no longer fit, and add a `migrations` step from each older major.
   */
  readonly major?: number
  /** One step per older major, each moving a hook entry's `args`; `renameEvent` is not allowed. */
  readonly migrations?: readonly IPartMigration[]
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

/** Named content slot specification inside `defineLayout`. */
export type ILayoutSlotSpec = {
  readonly required?: boolean
  readonly description?: string
}

/** Literal string or i18n `$t` reference usable inside document/head metadata. */
export type IDocumentText =
  | string
  | { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> }

/**
 * Attribute value allowed on document/head tags (`html`, `head`, `title`, `meta`, `link`,
 * `script`).
 */
export type IDocumentAttrValue = IDocumentText | number | boolean

/** Shared `attrs`, `data` (dataset), and `aria` fields supported on every document/head tag. */
export type IDocumentTagAttrs = {
  /** Arbitrary HTML attributes (`lang`, `dir`, `rel`, `href`, `src`, `nonce`, etc.). */
  readonly attrs?: Readonly<Record<string, IDocumentAttrValue>>
  /** `data-*` dataset attributes (literal or `$t`). */
  readonly data?: Readonly<Record<string, IDocumentAttrValue>>
  /** ARIA attributes (`role` -> `role`, other keys -> `aria-*`; literal or `$t`). */
  readonly aria?: Readonly<Record<string, IDocumentAttrValue>>
}

/** `<html>` element metadata specification. */
export type IDocumentHtmlSpec = IDocumentTagAttrs & {
  readonly lang?: IDocumentText
  readonly dir?: IDocumentText
  readonly className?: string
}

/** `<head>` element metadata specification. */
export type IDocumentHeadSpec = IDocumentTagAttrs

/** `<title>` element metadata specification (string, `$t`, or `{ text, attrs?, data?, aria? }`). */
export type IDocumentTitleSpec =
  | IDocumentText
  | (IDocumentTagAttrs & { readonly text: IDocumentText })

/** `<meta>` element metadata specification. */
export type IDocumentMetaSpec = IDocumentTagAttrs & {
  readonly key?: string
  readonly name?: string
  readonly property?: string
  readonly httpEquiv?: string
  readonly charset?: string
  readonly content?: IDocumentText
}

/** `<link>` element metadata specification. */
export type IDocumentLinkSpec = IDocumentTagAttrs & {
  readonly key?: string
  readonly rel?: string
  readonly href?: IDocumentText
  readonly as?: string
  readonly type?: string
  readonly media?: string
  readonly sizes?: string
  readonly crossOrigin?: string
  readonly integrity?: string
}

/** `<script>` element metadata specification. */
export type IDocumentScriptSpec = IDocumentTagAttrs & {
  readonly key?: string
  readonly src?: IDocumentText
  readonly type?: string
  readonly async?: boolean
  readonly defer?: boolean
  readonly crossOrigin?: string
  readonly integrity?: string
  readonly noModule?: boolean
  readonly text?: IDocumentText
}

/** Declarative document & `<head>` metadata attached to a project, layout, or page. */
export type IDocumentSpec = {
  readonly html?: IDocumentHtmlSpec
  readonly head?: IDocumentHeadSpec
  readonly title?: IDocumentTitleSpec
  /** Optional title template (e.g. `'%s(天枢)'`), wrapping resolved page `title` text. */
  readonly titleTemplate?: IDocumentText
  readonly meta?: readonly IDocumentMetaSpec[]
  readonly link?: readonly IDocumentLinkSpec[]
  readonly script?: readonly IDocumentScriptSpec[]
}

/** Layout config: reusable page layout shell unit (`layouts/<id>.ts` or `layouts/<id>.tsx`). */
export type ILayoutConfig = {
  readonly kind: 'layout'
  /** Localized layout name shown in the editor and agent tools. */
  readonly title?: ILocalizedText
  /** Exported React component rendering the layout shell (component mode). */
  readonly component?: string
  /** Pure metadata node tree rendering the layout shell (metadata-tree mode). */
  readonly root?: Readonly<Record<string, unknown>>
  /** Declared layout slots (`['header', 'content']` or keyed slot specs). */
  readonly slots?: readonly string[] | Readonly<Record<string, ILayoutSlotSpec>>
  /** Optional typed props accepted by the layout component or forwarded to its metadata root. */
  readonly props?: Readonly<Record<string, IPropSpec>>
  /** Optional default ARIA attributes applied to the layout root (`role`, `label`, etc.). */
  readonly aria?: Readonly<Record<string, unknown>>
  /** Optional default `data-*` attributes applied to the layout root. */
  readonly data?: Readonly<Record<string, unknown>>
  /** Optional default `tabIndex` applied to the layout root. */
  readonly tabIndex?: number
  /** Optional default inline CSS style applied to the layout root. */
  readonly style?: Readonly<Record<string, string | number>>
  /** Optional default CSS class name applied to the layout root. */
  readonly className?: string
  /** Optional default raw HTML attributes applied to the layout root. */
  readonly attrs?: Readonly<Record<string, unknown>>
  /** Optional document/head metadata (`html`, `head`, `title`, `meta`, `link`, `script`). */
  readonly document?: IDocumentSpec
}

/** One rule: its value with the name and the limits people and agents see. */
export type IRule = {
  readonly title: ILocalizedText
  readonly description?: ILocalizedText
  /** Any JSON value; a list may hold an ordered sequence of steps. */
  readonly value: unknown
  /** Lowest allowed number. */
  readonly min?: number
  /** Highest allowed number. */
  readonly max?: number
  /** Unit of the number, such as `px` or `day`. */
  readonly unit?: string
  /** Allowed values; a list value may hold only these. */
  readonly options?: readonly (string | number)[]
}

/** Rules under one name; an entry with a `value` is a rule, any other entry is a group. */
export type IRuleGroup = { readonly [name: string]: IRule | IRuleGroup }

/** A rule value with its literal types widened, so one unit can stand in for another. */
export type IWideValue<V> = V extends number
  ? number
  : V extends string
    ? string
    : V extends boolean
      ? boolean
      : V extends readonly (infer Item)[]
        ? readonly IWideValue<Item>[]
        : V extends object
          ? { readonly [K in keyof V]: IWideValue<V[K]> }
          : V

/** Plain values of a rule group: each rule is replaced by its value. */
export type IRuleValues<G> = {
  readonly [K in keyof G]: G[K] extends { readonly value: infer V }
    ? IWideValue<V>
    : IRuleValues<G[K]>
}

/**
 * Rules config (`rules/<id>.ts`): the numbers, colours, keys and steps that decide how a part, an
 * editor or a service behaves. Code reads the values and holds none of its own.
 */
export type IRulesConfig<R extends IRuleGroup = IRuleGroup> = {
  readonly kind: 'rules'
  readonly title: ILocalizedText
  readonly description?: ILocalizedText
  readonly rules: R
}

/**
 * Style rules: selector or at-rule → its declarations and nested rules, in output order. A list of
 * values is a fallback chain: a browser uses the last one it knows.
 */
export type IStyleRules = {
  readonly [selector: string]: string | readonly string[] | IStyleRules
}

/**
 * Style config (`styles/<id>.ts`): the look of one component as data. A plugin ships its styles
 * this way; a project restyles library classes with its own units, which come after the plugin's.
 */
export type IStyleConfig = {
  readonly kind: 'style'
  /** Name of the component these rules draw. */
  readonly title: ILocalizedText
  /** What the rules are for, read by agents and the material center. */
  readonly description?: ILocalizedText
  /** Place in the stylesheet: lower comes first; later rules win over earlier ones. */
  readonly order?: number
  /** Stylesheets imported before every rule. */
  readonly imports?: readonly string[]
  /** Folders Tailwind scans for class names. */
  readonly sources?: readonly string[]
  /** Tailwind variants: name → selector. */
  readonly variants?: Readonly<Record<string, string>>
  readonly rules: IStyleRules
  /** Why a rule is the way it is: selector → reason. */
  readonly notes?: Readonly<Record<string, string>>
}

/** Theme config: design token sets per theme name, default theme, and system-follow option. */
export type IThemeConfig = {
  readonly kind: 'theme'
  /** Default active theme name (e.g. `'dark'` or `'light'`). */
  readonly default: string
  /** When true, emits `@media (prefers-color-scheme: dark)` fallback rules. */
  readonly system?: boolean
  /**
   * CSS custom property maps keyed by theme name (e.g. `{ light: { '--background': '...' }, dark: {
   * ... } }`).
   */
  readonly tokens: Readonly<Record<string, Readonly<Record<string, string>>>>
  /**
   * Optional semantic CSS class rules expressed as metadata (keyed by class selector without
   * leading dot, mapping CSS property names to token-based values) emitted into generated
   * `theme.css`.
   */
  readonly classes?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/**
 * Why a hand-written part cannot be metadata (strict check `PART_ESCAPE_MISSING`):
 *
 * - `dom-measure`: DOM measurement or direct DOM work (overlay geometry, drag hit testing,
 *   `ResizeObserver`, focus trap);
 * - `third-party`: wraps a third-party runtime control (code editor, chart, Radix primitive);
 * - `native-render`: renders what nodes cannot express (canvas, WebGL, virtual scroller); the only
 *   kind allowed to map a list to JSX;
 * - `ui-state`: owns transient interaction state (a disclosure's open state) that its sub-parts share
 *   through context, without a third-party control;
 * - `primitive`: one intrinsic element as its root, with no state and no list.
 */
export const PartEscapeKind = {
  'dom-measure': 'dom-measure',
  'third-party': 'third-party',
  'native-render': 'native-render',
  'ui-state': 'ui-state',
  primitive: 'primitive'
} as const

export type PartEscapeKind = keyof typeof PartEscapeKind

/**
 * One declarative operation of a part migration step:
 *
 * - `rename`: renames a prop in `props` and `bind`;
 * - `remove`: deletes a prop from `props` and `bind`;
 * - `default`: writes a literal prop when neither `props` nor `bind` has it;
 * - `mapValue`: replaces a literal string prop found in `values`; bindings are left alone;
 * - `renameEvent`: renames a key of `on` and the same name in `agent.events`.
 */
export type IPartMigrationOp =
  | { readonly rename: { readonly from: string; readonly to: string } }
  | { readonly remove: { readonly prop: string } }
  | { readonly default: { readonly prop: string; readonly value: unknown } }
  | {
      readonly mapValue: {
        readonly prop: string
        readonly values: Readonly<Record<string, string>>
      }
    }
  | { readonly renameEvent: { readonly from: string; readonly to: string } }

/** Step of a part migration: the operations moving a node from major `from` to `from + 1`. */
export type IPartMigration = {
  readonly from: number
  readonly ops: readonly IPartMigrationOp[]
}

/** Escape declaration of a hand-written part: why it is not metadata, and its UI-only state. */
export type IPartEscape = {
  /** One sentence naming what metadata cannot express. */
  readonly reason: string
  readonly kind: PartEscapeKind
  /** Names of `useState`/`useReducer` values that are UI-only (hover, active drag, measured size). */
  readonly transient?: readonly string[]
}

/** Part config: plain React component (plugin material, domain widget, layout, or custom cell). */
export type IPartConfig = {
  readonly kind: 'part'
  readonly component: string
  /** Optional explicit library namespace (e.g. `shadcn`, `studio`, `layout`). */
  readonly library?: string
  /** Optional human title shown in editor palette, map inspector, and material center. */
  readonly title?: ILocalizedText
  /** Optional human/agent description shown in catalog and editor palette. */
  readonly description?: ILocalizedText
  /** Optional category label for grouping in editor palette and material center. */
  readonly category?: ILocalizedText
  /** Escape declaration; strict requires it on every hand-written part. */
  readonly escape?: IPartEscape
  /** Style units that draw this part (`<plugin>:<id>`), for rules its own markup relies on. */
  readonly styles?: readonly string[]
  /**
   * Major version of the part's props structure; 1 when left out. Raise it when old page nodes no
   * longer fit, and add a `migrations` step from each older major.
   */
  readonly major?: number
  /** One step per older major, each moving a page node from `from` to `from + 1`. */
  readonly migrations?: readonly IPartMigration[]
  /** Optional example prop records shown in catalog. */
  readonly examples?: readonly Readonly<Record<string, unknown>>[]
  /** Optional editor metadata including localized title/description/category, preview, and examples. */
  readonly editor?: {
    readonly title?: ILocalizedText
    readonly description?: ILocalizedText
    readonly category?: ILocalizedText
    readonly preview?: IPartPreviewSpec
    readonly examples?: readonly Readonly<Record<string, unknown>>[]
  }
  readonly props: Readonly<Record<string, IPropSpec>>
  readonly events: readonly string[]
  /** Optional declared event payload shapes keyed by event name (model id or `IPropSpec`). */
  readonly eventPayloads?: Readonly<Record<string, string | IPropSpec>>
  /** Optional named slot ids accepted by this part. */
  readonly slots?: readonly string[]
  /** Optional allowed parent part ids for editor drop validation. */
  readonly allowedParents?: readonly string[]
  /** Optional allowed child part ids for editor drop validation. */
  readonly allowedChildren?: readonly string[]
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
  /**
   * True for a region the end user resizes at run time (an `axis` prop picks `x` or `y`). The
   * generator passes `storageKey` (`<owner>/<nodeId>`, owner `layout:<id>` or the page id) for the
   * remembered size and, inside a generated grid, `trackVar` (the CSS custom property its tracks
   * follow) and `edge="start"` when the region is docked to the grid's far side.
   */
  readonly resizableRegion?: boolean
  /**
   * True for a region the end user moves to another grid cell at run time. The generator passes
   * `storageKey` (`<owner>/<nodeId>`) as for a resizable region, but never `trackVar`: a moved
   * region leaves the cells whose tracks a `trackVar` sizes.
   */
  readonly movableRegion?: boolean
  /** Optional typed style hooks (mapped to CSS custom properties `--<hook>`). */
  readonly styleHooks?: Readonly<Record<string, 'color' | 'length' | 'token' | 'number' | 'string'>>
}

/** Declarative subscription mirroring a resource read snapshot into an app-scoped store field. */
export type IProjectBootMirrorSpec = {
  /** Resource read reference in `<resourceId>.<readOp>` form. */
  readonly resource: string
  /** Target app-scoped store id receiving the mirrored snapshot. */
  readonly store: string
  /** Store field receiving `snapshot.data` when defined. */
  readonly field: string
  /** Optional store field receiving `snapshot.status` (`'loading' | 'ready' | 'error'`). */
  readonly statusField?: string
  /** When true, skips writing `field` when `snapshot.data` is an object with `ok: false`. */
  readonly skipOnErrorResult?: boolean
}

/** Declarative reference to a named export on a scanned project unit (`<kind>:<id>`). */
export type IProjectBootUnitExportRef = {
  /** Scanned unit key in `<kind>:<id>` form (e.g. `'resource:api'`). */
  readonly unit: string
  /** Named export identifier imported from that unit module. */
  readonly export: string
}

/**
 * Declarative client startup hook invoked by generated `bootApp()` with explicitly declared
 * generated wiring handles (stores, resource reads, i18n, unit exports, and static options).
 */
export type IProjectBootHookSpec = {
  /** Helper unit id (`helpers/<id>.ts`) owning the boot function. */
  readonly helper: string
  /** Named exported function on the helper unit invoked during `bootApp()`. */
  readonly run: string
  /** When true, injects the generated `i18n` runtime handle when the project declares messages. */
  readonly i18n?: boolean
  /** App-scoped store ids injected under `ctx.stores.<id>`. */
  readonly stores?: readonly string[]
  /** Resource ids whose declared read handles are injected under `ctx.readers.<resourceId>.<op>`. */
  readonly readers?: readonly string[]
  /**
   * Named unit exports injected under `ctx.exports.<key>` (resolved statically via scanned unit
   * metadata so helpers never bypass unit boundaries with direct cross-folder imports).
   */
  readonly exports?: Readonly<Record<string, IProjectBootUnitExportRef>>
  /** Optional static JSON-literal options passed under `ctx.options`. */
  readonly options?: Readonly<Record<string, unknown>>
}

/** Declarative client bootstrap wiring emitted into generated `boot.ts` by target codegen. */
export type IProjectBootConfig = {
  /** Resource-read-to-store mirrors registered synchronously when `bootApp()` runs. */
  readonly mirrors?: readonly IProjectBootMirrorSpec[]
  /** Ordered client startup hooks invoked synchronously when `bootApp()` runs. */
  readonly hooks?: readonly IProjectBootHookSpec[]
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
  /** When true, `checkProject` enforces all metadata-first granularity, i18n, and app-UI gates. */
  readonly strictMetadata?: boolean
  /**
   * Optional project-wide document/head metadata (`html`, `head`, `title`, `meta`, `link`,
   * `script`).
   */
  readonly document?: IDocumentSpec
  /** Optional declarative client bootstrap wiring (resource-to-store mirrors and startup hooks). */
  readonly boot?: IProjectBootConfig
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
  | IThemeConfig
  | IStyleConfig
  | IRulesConfig
  | IPartConfig
  | IFlowConfig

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

/** Declares an application error code catalog (`errors/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineErrors(config: Omit<IErrorsConfig, 'kind'>): IErrorsConfig {
  return { kind: 'errors', ...config }
}

/** Declares a context unit (`contexts/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineContext(config: Omit<IContextConfig, 'kind'>): IContextConfig {
  return { kind: 'context', ...config }
}

/** Declares a model unit (`models/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineModel(config: Omit<IModelConfig, 'kind'>): IModelConfig {
  return { kind: 'model', ...config }
}

/**
 * One transition of a flow step: move to step `to`, when derive `when` holds (always when left
 * out).
 */
export type IFlowTransition = {
  readonly to: string
  /** Derive id whose result decides the transition (a pure derivation). */
  readonly when?: string
}

/** One step of a flow: the Features it needs and its transitions, first matching one wins. */
export type IFlowStep = IMaterialDisplayMeta & {
  /** Feature names the step needs; plugins provide them (`IPartPlugin.features`). */
  readonly features?: readonly string[]
  /** Transitions in priority order; a step without them ends the flow. */
  readonly next?: readonly IFlowTransition[]
}

/**
 * Flow framework config (`flows/<id>.ts`): named steps, the step it starts at, and each step's
 * Features. The flow is enabled when every Feature its steps need is provided.
 */
export type IFlowConfig = IMaterialDisplayMeta & {
  readonly kind: 'flow'
  readonly start: string
  readonly steps: Readonly<Record<string, IFlowStep>>
}

/** Declares a flow unit (`flows/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineFlow(config: Omit<IFlowConfig, 'kind'>): IFlowConfig {
  return { kind: 'flow', ...config }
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

/** Declares a layout shell unit (`layouts/<id>.tsx` or `layouts/<id>/index.tsx`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineLayout(config: Omit<ILayoutConfig, 'kind'>): ILayoutConfig {
  return { kind: 'layout', ...config }
}

/** Declares a theme & design token unit (`themes/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineTheme(config: Omit<IThemeConfig, 'kind'>): IThemeConfig {
  return { kind: 'theme', ...config }
}

/** Declares a style unit (`styles/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineStyle(config: Omit<IStyleConfig, 'kind'>): IStyleConfig {
  return { kind: 'style', ...config }
}

/** Rules unit a prop follows when no node binds others; undefined for any other prop. */
export function defaultRulesOf(spec: IPropSpec): string | undefined {
  return typeof spec === 'object' && 'rules' in spec ? spec.rules : undefined
}

/** Declares a rules unit (`rules/<id>.ts`). */
/* #__NO_SIDE_EFFECTS__ */
export function defineRules<const R extends IRuleGroup>(
  config: Omit<IRulesConfig<R>, 'kind'>
): IRulesConfig<R> {
  return { kind: 'rules', ...config }
}

/** True for one rule; a group has no `value` of its own. */
export function isRule(entry: IRule | IRuleGroup): entry is IRule {
  return Object.hasOwn(entry, 'value')
}

/** Plain values of `group`, keyed like the group. */
function valuesOf(group: IRuleGroup): Record<string, unknown> {
  /** Values by rule or group name. */
  const values: Record<string, unknown> = {}
  for (const [name, entry] of Object.entries(group))
    values[name] = isRule(entry) ? entry.value : valuesOf(entry)
  return values
}

/** Values of a rules unit without names and limits, the form code reads. */
export function ruleValues<R extends IRuleGroup>(config: { readonly rules: R }): IRuleValues<R> {
  return valuesOf(config.rules) as IRuleValues<R>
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

export {
  ASSET_DOMAINS,
  ASSET_KIND_DOMAIN,
  AssetDomain,
  AssetKind,
  AssetScope,
  listAssetKindsByDomain,
  resolveScopedAssets,
  type IAssetVersionLock,
  type IResolveScopedAssetsInput,
  type IResolvedAssetEntry,
  type IScopedAssetRecord
} from './scoped-assets.ts'
export {
  deriveProjectPackageManifest,
  deriveThemeCssEntries,
  ProjectPackageKind,
  ThemeStrategyMode,
  type IDerivedPackageManifest,
  type IDeriveProjectPackageInput,
  type IDeriveThemeCssInput,
  type IPackageRepositorySpec,
  type IRiskOverrideRule,
  type IThemeStrategy
} from './preset-manifest.ts'
export {
  THEME_SAMPLE_PATH,
  themeSampleNodes,
  themeSampleSource,
  type IThemeSampleNode
} from './theme-sample.ts'
export { buildDefineTemplate, type IExtractedDefineMetadata } from './define-extract.ts'

/**
 * What an effect run receives: event detail/args, declared stores/resources, `raise`, and optional
 * `signal`.
 */
export type IEffectContext = {
  readonly detail: unknown
  readonly stores: Readonly<Record<string, IStoreHandle<any>>>
  readonly resources: Readonly<
    Record<string, Readonly<Record<string, (args?: any) => Promise<any>>>>
  >
  readonly features?: Readonly<Record<string, unknown>>
  readonly raise: IErrorRaiser<string>
  readonly signal?: AbortSignal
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
