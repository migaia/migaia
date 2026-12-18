/** Shared scanner metadata types and pure lookup/guard helpers (`framework/scan-types.ts`). */
import type { IColumn, IConfig, IDocumentSpec, IDocumentText, IProjectConfig } from './define.ts'
import type { IProjectAliases } from './project-aliases.ts'
import type { ILineCol } from './loc.ts'
import type { IPluginRegistry } from './plugin-registry.ts'
import type {
  IBehaviorDismiss,
  IBehaviorRole,
  IBehaviorSpec,
  IBoundarySpec,
  ICatchClause,
  IEventChain,
  IFragmentDefinition,
  IFragmentSlotSpec,
  IFragmentUnit,
  IModifier,
  INodeFormSpec,
  IPartSlotOverride,
  IRoutePrefetchMode,
  IRouteScrollMode,
  IStep,
  IStepControlFlow,
  IStepInto
} from './scan-step-types.ts'

export type {
  IBehaviorDismiss,
  IBehaviorRole,
  IBehaviorSpec,
  IBoundarySpec,
  ICatchClause,
  IEventChain,
  IFragmentDefinition,
  IFragmentSlotSpec,
  IFragmentUnit,
  IModifier,
  INodeFormSpec,
  IPartSlotOverride,
  IRoutePrefetchMode,
  IRouteScrollMode,
  IStep,
  IStepControlFlow,
  IStepInto
}

/** Kind folders scanned inside a project, in a fixed compile-time order. */
export const KIND_FOLDERS = {
  stores: 'store',
  derives: 'derive',
  resources: 'resource',
  effects: 'effect',
  errors: 'errors',
  contexts: 'context',
  models: 'model',
  hooks: 'hook',
  helpers: 'helper',
  messages: 'messages',
  layouts: 'layout',
  themes: 'theme',
  styles: 'style',
  rules: 'rules',
  flows: 'flow',
  parts: 'part'
} as const

/** Origin tier of a unit (used for unqualified part resolution priority). */
export type IUnitOrigin = 'project' | 'library' | 'plugin'

/** One unit found in the project or a registered plugin. */
export type IUnit = {
  readonly kind: IConfig['kind']
  /** Canonical unit id (`<id>` for project units, `<source>:<id>` for library/plugin parts). */
  readonly id: string
  /** Local unqualified id (`<id>` without any `<source>:` prefix). */
  readonly localId: string
  /** Optional namespace source (plugin name or declared library id). */
  readonly source?: string
  /** Optional locked revision or version of the source library. */
  readonly version?: string
  /** Resolution origin tier: project first, then declared library, then plugin. */
  readonly origin: IUnitOrigin
  /** Absolute path of the module. */
  readonly file: string
  /** Display path relative to the project root (or `plugins/<name>/...`). */
  readonly path: string
  /** Path relative to the workspace root, the same base page locations use. */
  readonly repoPath?: string
  readonly config: IConfig
  /** Named exports of the module stored as a Set for O(1) lookups. */
  readonly exports: ReadonlySet<string>
  /** Runtime (non-type) import specifiers in the module. */
  readonly runtimeImports: readonly string[]
  /** Exact 1-based `{ line, column }` of the `defineXXX(...)` call, when scanned from source. */
  readonly defineLoc?: ILineCol
  /** Exact 1-based `{ line, column }` of each named export declaration. */
  readonly exportLocs?: ReadonlyMap<string, ILineCol>
  /** Exact 1-based `{ line, column }` of each top-level key inside `defineXXX({ ... })`. */
  readonly configKeyLocs?: ReadonlyMap<string, ILineCol>
  /** Location of each metadata-tree node of the config's `root`, keyed by JSON pointer. */
  readonly treeLocs?: ReadonlyMap<string, ILineCol>
  /** Statically evaluated plain-literal `const` export values (used for typed store state emission). */
  readonly literals?: ReadonlyMap<string, unknown>
}

/**
 * A prop or aria binding: store slice, derive (with optional params), context field, resource
 * snapshot/sub-path, hook result, i18n `$t`, template `$item`, `$route`, or `$env`.
 */
export type IBinding =
  /**
   * Store slice; with `key` (literal or `{ "$item": "<field>" }`) reads one entry of a keyed record
   * in O(1).
   */
  | { readonly store: string; readonly select: string; readonly key?: unknown }
  | {
      readonly derive: string
      readonly select?: string
      /**
       * Extra input passed to the derive's compute. A value may be a literal or a binding; a bound
       * value is read live, so the derive recomputes when it changes.
       */
      readonly params?: Readonly<Record<string, unknown>>
    }
  | { readonly context: string; readonly field: string }
  | { readonly resource: string; readonly select?: string }
  | { readonly hook: string; readonly field?: string }
  | { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> }
  | { readonly $item: string | true }
  | { readonly $route: string | true }
  | { readonly $env: string }
  /** Value, or group of values, of a rules unit; `select` is the dotted rule path. */
  | { readonly rules: string; readonly select?: string }
  /**
   * Uploaded asset reference by content hash, resolving to dev URL in dev and public tenant URL in
   * prod.
   */
  | { readonly $asset: string }
  /**
   * Field handle of the nearest ancestor `node.form`: value, or one handle key via `select`
   * (`error`, `controlId`, `ariaInvalid`...).
   */
  | { readonly $field: string; readonly select?: string }
  /**
   * Form-level state of the nearest ancestor `node.form` (`canSubmit`, `submitBlocked`,
   * `errorCount`, `announcement`, `statusText`...).
   */
  | { readonly $form: string }

/** Declarative condition expression for node `when` rendering and step-level `when` branches. */
export type ICondition =
  | IBinding
  | { readonly $result: string | true }
  | { readonly $error: string | true }
  | { readonly $event: string | true }
  | { readonly $eq: readonly [unknown, unknown] }
  | { readonly $ne: readonly [unknown, unknown] }
  | { readonly $not: ICondition }
  | { readonly $and: readonly ICondition[] }
  | { readonly $or: readonly ICondition[] }

/** Virtual list windowing configuration for large `template` lists. */
export type IVirtualListConfig = {
  readonly itemHeight: number
  readonly overscan?: number
  readonly height?: number
}

/** List template configuration on a node (`template` layer). */
export type IListTemplate = {
  readonly rows: IBinding
  readonly itemKey?: string
  /** When true on a keyed store array, emits a memoized `RowItem` subscribing per-row in O(1). */
  readonly rowSubscribe?: boolean
  readonly virtual?: IVirtualListConfig
}

/** Hook invocation declared in a node's `hooks` layer. */
export type INodeHook = {
  readonly use: string
  readonly as: string
  readonly args?: Readonly<Record<string, unknown>>
  /** Major of the hook the entry was written for; 1 when left out. */
  readonly major?: number
  /** Dynamic or static flag forwarded to hook options to start/stop side effects. */
  readonly enabled?: IBinding | boolean
}

/**
 * Node layout layer: the base `layout` of a node and the overrides in `responsive[bp].layout`.
 * Container keys (`display` … `rowHeight`) shape the node's own children; cell keys (`colStart`,
 * `colSpan`, `rowStart`, `rowSpan`) place the node inside a grid parent, in 1-based grid lines as
 * CSS grid uses them.
 */
export type INodeResponsiveLayoutSpec = {
  readonly display?: 'flex' | 'grid' | 'block'
  readonly direction?: 'row' | 'column'
  readonly wrap?: 'nowrap' | 'wrap'
  /** Gap between children: a spacing step (`'4'`), a theme token (`'--s4'`) or a CSS length. */
  readonly gap?: string
  readonly align?: string
  readonly justify?: string
  /** Grid column count (`'12'`) or a CSS track list. */
  readonly columns?: string
  /** Height of each implicit grid row, as a CSS length (`'80px'`). */
  readonly rowHeight?: string
  /** First grid column the node occupies (1-based). */
  readonly colStart?: number
  readonly colSpan?: number
  /** First grid row the node occupies (1-based). */
  readonly rowStart?: number
  readonly rowSpan?: number
  readonly padding?: string
  readonly margin?: string
}

/**
 * Responsive overrides applied at a named breakpoint (`mobile`/`tablet`/`desktop` or
 * `sm`/`md`/`lg`/`xl`).
 */
export type INodeResponsiveSpec = {
  readonly style?: Readonly<Record<string, string>>
  readonly className?: string
  readonly hidden?: boolean
  readonly layout?: INodeResponsiveLayoutSpec
}

/** Supported interactive and visual state names on a page node. */
export const NodeStateName = {
  hover: 'hover',
  focus: 'focus',
  disabled: 'disabled',
  loading: 'loading',
  empty: 'empty'
} as const
export type NodeStateName = keyof typeof NodeStateName

/** State-specific styling and prop overrides on a page node. */
export type INodeStateSpec = {
  readonly className?: string
  readonly style?: Readonly<Record<string, string>>
  readonly props?: Readonly<Record<string, unknown>>
}

/** One node of a page tree in metadata. */
export type IPageNode = {
  readonly id: string
  readonly part: string
  /** Optional fragment id (`<plugin>:<id>` or `<id>`) expanded in place or recursively. */
  readonly fragment?: string
  /** Inside a fragment root tree: named slot placeholder replaced by caller's `node.slots[name]`. */
  readonly slot?: string
  /** Named slot subtrees or `{ part, props? }` overrides supplied to a fragment or composite. */
  readonly slots?: Readonly<Record<string, IPageNode | IPartSlotOverride>>
  /**
   * Binds this node to one model field of the nearest ancestor `node.form` (value, change, blur,
   * id, ARIA).
   */
  readonly field?: string
  /** Declarative form controller layer (`model`, optional `engine`, `discriminator`, `branches`). */
  readonly form?: INodeFormSpec
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, IBinding>>
  /** Event wiring: an effect id (shorthand) or an event chain. */
  readonly on?: Readonly<Record<string, string | IEventChain>>
  /** Conditional rendering predicate. */
  readonly when?: ICondition
  /** List rendering configuration; children may bind `{ "$item": "<field>" | true }`. */
  readonly template?: IListTemplate
  /** Hooks attached to this node component. */
  readonly hooks?: readonly INodeHook[]
  /** Section-scoped store id(s) instantiated and provided by this node's React Context. */
  readonly sectionStore?: string | readonly string[]
  /** Alias for `sectionStore` listing section-scoped stores provided by this node. */
  readonly stores?: readonly string[]
  /** Explicitly opt in/out of React.memo (default true). */
  readonly memo?: boolean
  /** Wrap node component in React.forwardRef. */
  readonly forwardRef?: boolean
  /** Error boundary layer wrapping this node. */
  readonly boundary?: IBoundarySpec
  /** Interactive behavior & derived ARIA layer. */
  readonly behavior?: IBehaviorSpec
  /** Tailwind utility / semantic className passed to the part. */
  readonly className?: string
  /** Aria attributes: literal values or bindings (`role` emits `role`, others `aria-*`). */
  readonly aria?: Readonly<Record<string, unknown>>
  /** `data-*` attributes (e.g. `testid` -> `data-testid`): literal values or bindings. */
  readonly data?: Readonly<Record<string, unknown>>
  /** Optional keyboard focus order (`tabIndex`): literal number or binding. */
  readonly tabIndex?: number | IBinding
  /** Arbitrary HTML attributes (`id`, `title`, `dir`, `lang`, etc.): literal values or bindings. */
  readonly attrs?: Readonly<Record<string, unknown>>
  /** Style: CSS properties, styleHooks, or free-layout `x`/`y`/`w`/`h`. */
  readonly style?: Readonly<Record<string, string | number>>
  /** Base layout layer: grid or flex container settings and the node's own grid cell. */
  readonly layout?: INodeResponsiveLayoutSpec
  /** Responsive per-breakpoint overrides (`mobile`/`tablet`/`desktop` or `sm`/`md`/`lg`/`xl`). */
  readonly responsive?: Readonly<Record<string, INodeResponsiveSpec>>
  /** Interactive and visual state overrides (`hover`, `focus`, `disabled`, `loading`, `empty`). */
  readonly states?: Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>
  /** Optional declarative motion layer configuration owned by a motion plugin. */
  readonly motion?: Readonly<Record<string, unknown>>
  readonly context?: string
  /** Events an end-user agent may trigger on this node; none when left out. */
  readonly agent?: IAgentDeclaration
  /** Major of the part this node was written for; 1 when left out. */
  readonly partMajor?: number
  readonly children?: readonly IPageNode[]
}

/**
 * End-user agent declaration of a page node: the events an agent may trigger (each must have steps
 * in `on`) and an optional sentence, literal or `$t`, shown to the agent.
 */
export type IAgentDeclaration = {
  readonly events: readonly string[]
  readonly describe?: string | { readonly $t: string }
}

/** One page: metadata only. */
export type IPage = {
  readonly id: string
  readonly path: string
  /** Repo-relative path to the page JSON file. */
  readonly repoPath?: string
  /**
   * Pre-indexed RFC 6901 JSON Pointer -> `{ line, column }` locations for exact node/layer/event
   * loc.
   */
  readonly pointerLocs?: ReadonlyMap<string, ILineCol>
  readonly onMount?: string
  readonly route?: string
  readonly parent?: string
  readonly redirect?: string
  readonly title?: IDocumentText
  /** Declarative document & `<head>` metadata (`html`, `head`, `title`, `meta`, `link`, `script`). */
  readonly document?: IDocumentSpec
  readonly layout?: string
  /** Props passed from the page (literals, `$t`, `$route`, or store/derive bindings) into `layout`. */
  readonly layoutProps?: Readonly<Record<string, unknown>>
  /** Additional named slots supplied by the page to `layout` alongside the primary `root` content. */
  readonly layoutSlots?: Readonly<Record<string, IPageNode | IPartSlotOverride>>
  /** ARIA attributes merged onto the page's `layout` root. */
  readonly layoutAria?: Readonly<Record<string, unknown>>
  /** `data-*` attributes merged onto the page's `layout` root. */
  readonly layoutData?: Readonly<Record<string, unknown>>
  /** `tabIndex` override applied to the page's `layout` root. */
  readonly layoutTabIndex?: number | IBinding
  /** Inline CSS style merged onto the page's `layout` root. */
  readonly layoutStyle?: Readonly<Record<string, string | number>>
  /** CSS class name merged onto the page's `layout` root. */
  readonly layoutClassName?: string
  /** Raw HTML attributes merged onto the page's `layout` root. */
  readonly layoutAttrs?: Readonly<Record<string, unknown>>
  readonly lazy?: boolean
  readonly loader?: string
  readonly action?: string
  readonly guard?: string
  readonly leaveGuard?: string
  readonly scroll?: IRouteScrollMode
  readonly prefetch?: IRoutePrefetchMode
  readonly root: IPageNode
}

/** Three-tier O(1) index for unqualified part resolution (`project` -> `libraries` -> `plugins`). */
export type IPartResolutionIndex = {
  readonly project: ReadonlyMap<string, IUnit>
  readonly libraries: ReadonlyMap<string, readonly IUnit[]>
  readonly plugins: ReadonlyMap<string, readonly IUnit[]>
}

/** Result of resolving a qualified (`<source>:<id>`) or unqualified (`<id>`) part reference. */
export type IPartResolution =
  | { readonly status: 'found'; readonly unit: IUnit }
  | { readonly status: 'missing' }
  | { readonly status: 'ambiguous'; readonly candidates: readonly string[] }

/** Metadata of one discovered project under `project/<org>/<name>/`. */
export type IDiscoveredProject = {
  readonly id: string
  readonly org: string
  readonly project: string
  readonly title: string
  readonly root: string
  readonly outDir: string
  readonly isStudio: boolean
  readonly isLibrary?: boolean
  readonly previewUrl: string
}

/** The scanned project including its own units, registered plugins, config, and pages. */
export type IProject = {
  readonly root: string
  readonly info: {
    readonly org: string
    readonly project: string
    readonly title?: string
    readonly studio?: boolean
    readonly library?: boolean
  }
  readonly config: IProjectConfig
  readonly units: ReadonlyMap<string, IUnit>
  readonly unitFiles: ReadonlySet<string>
  readonly pluginRoots: readonly string[]
  /** Merged plugin extension registry loaded from registered plugins' `entry` modules. */
  readonly pluginRegistry: IPluginRegistry
  readonly partIndex: IPartResolutionIndex
  /** Pre-indexed library stores keyed by unqualified `localId` for O(1) store resolution. */
  readonly libraryStores?: ReadonlyMap<string, readonly IUnit[]>
  /** Scanned declarative fragments from project `fragments/` and plugin `fragmentsDir`. */
  readonly fragments: ReadonlyMap<string, IFragmentUnit>
  readonly pages: readonly IPage[]
  /** Initial state keys of every store, used by the editor to list bindable fields. */
  readonly storeShapes: ReadonlyMap<string, readonly string[]>
  /**
   * Path aliases from the project `tsconfig.json` (`compilerOptions.paths`), read once per scan.
   * Optional so hand-built project objects stay valid; absent means no aliases.
   */
  readonly aliases?: IProjectAliases
}

/** Unit key: `<kind>:<id>`. */
export const unitKey = (kind: string, id: string): string => `${kind}:${id}`

/** Normalizes the effect-id shorthand to a chain. */
export const chainOf = (wiring: string | IEventChain): IEventChain =>
  typeof wiring === 'string' ? { steps: [{ effect: wiring }] } : wiring

/** Keys that name a binding's source; a binding holds one of them as a string. Bounded: six keys. */
const BINDING_SOURCE_KEYS = ['store', 'derive', 'context', 'resource', 'hook', 'rules'] as const

/** True when `value` names a binding source by a string under one of `BINDING_SOURCE_KEYS`. */
function namesBindingSource(value: object): boolean {
  return BINDING_SOURCE_KEYS.some(
    (key) => typeof (value as Readonly<Record<string, unknown>>)[key] === 'string'
  )
}

/**
 * True for a binding object (as opposed to a literal) in bind/aria/data. A source key holding
 * anything but a string (step arguments with a nested binding under `store`, say) is a plain
 * object.
 */
export const isBinding = (value: unknown): value is IBinding =>
  typeof value === 'object' &&
  value !== null &&
  (namesBindingSource(value) ||
    '$t' in value ||
    '$item' in value ||
    '$route' in value ||
    '$env' in value ||
    '$asset' in value ||
    '$field' in value ||
    '$form' in value)

/** True for an uploaded asset binding (`{ "$asset": "<hash>" }`). */
export const isAssetRef = (value: unknown): value is { readonly $asset: string } =>
  typeof value === 'object' && value !== null && '$asset' in value

/** True for a row-item binding (`{ "$item": "<field>" }` or `{ "$item": true }`). */
export const isItemRef = (value: unknown): value is { readonly $item: string | true } =>
  typeof value === 'object' && value !== null && '$item' in value

/** True for an i18n binding (`{ "$t": "ns:key", "args"? }`). */
export const isI18nRef = (
  value: unknown
): value is { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> } =>
  typeof value === 'object' && value !== null && '$t' in value

/** True for a `then`-step result reference (`{ "$result": true | "<field>" }`). */
export const isResultRef = (value: unknown): value is { readonly $result: true | string } =>
  typeof value === 'object' && value !== null && '$result' in value

/** True for a `catch`-step error reference (`{ "$error": true | "code" | "message" | "<field>" }`). */
export const isErrorRef = (value: unknown): value is { readonly $error: true | string } =>
  typeof value === 'object' && value !== null && '$error' in value

/** Extracts the `columns` prop array from a node, if present. */
export const columnsOf = (node: IPageNode): readonly IColumn[] =>
  Array.isArray(node.props?.columns) ? (node.props.columns as readonly IColumn[]) : []

/** Returns the section-scoped store ids provided by `node` in declaration order. */
export function sectionStoresOf(node: IPageNode): readonly string[] {
  /** Deduplicated section store ids preserving insertion order. */
  const out: string[] = []
  /** Tracks already added store ids for O(1) dedup. */
  const seen = new Set<string>()
  /** Normalized `sectionStore` entries. */
  const primary =
    node.sectionStore === undefined
      ? []
      : typeof node.sectionStore === 'string'
        ? [node.sectionStore]
        : node.sectionStore
  for (const id of primary) {
    if (!seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  for (const id of node.stores ?? []) {
    if (!seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

/** Parses a derive `reads` entry (`'orders'` or `'orders.items'`) into `{ store, field? }`. */
export function parseStoreRead(entry: string): { readonly store: string; readonly field?: string } {
  /** Position of the optional field separator dot. */
  const dot = entry.indexOf('.')
  if (dot < 0) return { store: entry }
  return { store: entry.slice(0, dot), field: entry.slice(dot + 1) }
}

/**
 * Resolves a qualified (`<source>:<id>`) or unqualified (`<id>`) part reference in O(1).
 * Unqualified lookup order: project-local parts -> declared libraries -> registered plugins.
 * Ambiguous matches across multiple libraries or multiple plugins return `{ status: 'ambiguous'
 * }`.
 */
export function resolvePartId(project: IProject, ref: string): IPartResolution {
  if (ref.includes(':')) {
    /** Direct qualified lookup in `project.units`. */
    const found = project.units.get(unitKey('part', ref))
    return found && found.config.kind === 'part'
      ? { status: 'found', unit: found }
      : { status: 'missing' }
  }
  /** Tier 1: project-local unqualified part. */
  const local = project.partIndex.project.get(ref)
  if (local !== undefined) return { status: 'found', unit: local }
  /** Tier 2: project-declared library parts. */
  const libMatches = project.partIndex.libraries.get(ref)
  if (libMatches !== undefined && libMatches.length > 0) {
    return libMatches.length === 1
      ? { status: 'found', unit: libMatches[0] }
      : { status: 'ambiguous', candidates: libMatches.map((u) => u.id) }
  }
  /** Tier 3: registered plugin parts. */
  const pluginMatches = project.partIndex.plugins.get(ref)
  if (pluginMatches !== undefined && pluginMatches.length > 0) {
    return pluginMatches.length === 1
      ? { status: 'found', unit: pluginMatches[0] }
      : { status: 'ambiguous', candidates: pluginMatches.map((u) => u.id) }
  }
  return { status: 'missing' }
}

/**
 * Resolves a qualified (`<lib>:<id>`) or unqualified (`<id>`) store reference in O(1).
 * Project-local stores resolve first; otherwise pre-indexed `libraryStores` match by `localId` and
 * return `ambiguous` if multiple libraries define the same id.
 */
export function resolveStoreId(project: IProject, ref: string): IPartResolution {
  /** Direct lookup by canonical store unit key. */
  const direct = project.units.get(unitKey('store', ref))
  if (direct !== undefined && direct.config.kind === 'store') {
    return { status: 'found', unit: direct }
  }
  if (ref.includes(':')) return { status: 'missing' }
  /** Pre-indexed library stores matching `localId === ref` in O(1). */
  const matches = project.libraryStores?.get(ref)
  if (matches === undefined || matches.length === 0) return { status: 'missing' }
  if (matches.length === 1) return { status: 'found', unit: matches[0] }
  return { status: 'ambiguous', candidates: matches.map((u) => u.id) }
}
