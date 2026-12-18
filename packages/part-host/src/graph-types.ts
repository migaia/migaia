/** Relationship graph data types and constants (`framework/graph-types.ts`). */
import type { ILocalizedText, IPropSpec } from './define.ts'
import type { ILocation } from './loc.ts'

/** Edge types in the relationship graph. */
export type IEdgeType =
  | 'instance-of' // page node -> part
  | 'uses-cell' // table node -> cell part (or template part)
  | 'uses-hook' // page node -> hook
  | 'uses-helper' // unit -> helper
  | 'uses-i18n' // page node -> messages namespace
  | 'reads' // node/derive/effect/context -> store/derive/context/resource
  | 'writes' // effect -> store, node event (set step) -> store
  | 'calls' // effect -> resource
  | 'handled-by' // node event -> effect
  | 'provides' // node -> context or section-scoped store
  | 'on-mount' // page -> effect
  | 'raises' // effect -> errors:<id>#<code>
  | 'handles' // page node -> errors:<id>#<code>
  | 'has-operation' // resource -> resource:<id>#<op>
  | 'uses-fragment' // page node -> fragment:<id>
  | 'styled-by' // page node (class name) or part (styles) -> style
  | 'uses-layout' // page -> layout:<id>
  | 'fills-slot' // page node -> slot:<fragment>#<slot>
  | 'contains' // page -> root node, fragment -> slot
// flow -> derive uses 'reads' (label `<step>→<target>`)

/** Standard DOM and observer event names allowed on any node even if not listed in `part.events`. */
export const STANDARD_DOM_EVENTS = new Set([
  'click',
  'dblclick',
  'contextmenu',
  'mousedown',
  'mouseup',
  'mousemove',
  'mouseenter',
  'mouseleave',
  'pointerdown',
  'pointermove',
  'pointerup',
  'keydown',
  'keyup',
  'input',
  'change',
  'focus',
  'blur',
  'submit',
  'scroll',
  'wheel',
  'dragstart',
  'dragover',
  'dragleave',
  'drop',
  'dragend',
  'touchstart',
  'touchmove',
  'touchend',
  'visible',
  'hidden',
  'reach-end',
  'resize',
  'mutate',
  'window-resize',
  'window-scroll',
  'media-query',
  'outside',
  'longpress',
  'swipe',
  'drag'
])

/** One edge. `label` says which prop, event or field it came from. */
export type IEdge = {
  readonly from: string
  readonly to: string
  readonly type: IEdgeType
  readonly label?: string
}

/** Graph node. Units use `<kind>:<id>`; page nodes use `node:<page>/<node>`; pages use `page:<id>`. */
export type IGraphNode = {
  readonly key: string
  readonly kind: string
  readonly id: string
  /** Optional declared localized human title (`{ zh, en }`, `{ $t }`, or plain string). */
  readonly title?: ILocalizedText
  /** Optional declared localized human description (`{ zh, en }`, `{ $t }`, or plain string). */
  readonly description?: ILocalizedText
  /** Source file of a unit, or the page file of a page node. */
  readonly path: string
  /** Exact repository-relative file location with line/column or JSON pointer. */
  readonly loc?: ILocation
  /** Material a unit runs (effect `run`, derive `compute`, part `component`, hook `use`). */
  readonly material?: string
  /** Origin tier of a unit (`project`, `library`, or `plugin`). */
  readonly origin?: string
  /** Optional library alias or plugin name that owns this unit. */
  readonly source?: string
  /** Optional locked library revision or version string. */
  readonly version?: string
  /**
   * Typed prop spec a part declares (part units only), so a node or part query tells an agent which
   * props and options the part accepts.
   */
  readonly propSpec?: Readonly<Record<string, IPropSpec>>
  /** Named slots a part declares (part units only), such as an overlay's `trigger`. */
  readonly slots?: readonly string[]
  /** Props a layout region passes to its part, as declared in metadata (layout nodes only). */
  readonly props?: Readonly<Record<string, unknown>>
  /** Base layout layer of a layout region (container and cell keys; layout nodes only). */
  readonly layout?: Readonly<Record<string, unknown>>
  /** Events handed to end-user agents, with their kinds (page nodes only). */
  readonly agentEvents?: readonly { readonly event: string; readonly kind: 'ui' | 'write' }[]
  /** Sentence shown to end-user agents (page nodes only); a `$t` key stays as given. */
  readonly agentDescribe?: string | { readonly $t: string }
  /** What a resource operation is (resource operation nodes only). */
  readonly opKind?: IResourceOpKind
  /** Transport of a stream operation: `sse` or `websocket` (stream operation nodes only). */
  readonly transport?: 'sse' | 'websocket'
  /** Fold of a stream operation: `replace`, `append` or an exported function name. */
  readonly fold?: string
  /** Whether every Feature the flow's steps need is provided (flow nodes only). */
  readonly flowEnabled?: boolean
  /** Step and Feature pairs no plugin provides, in declaration order (flow nodes only). */
  readonly flowMissing?: readonly { readonly step: string; readonly feature: string }[]
  /** Tags a stream operation invalidates when events arrive. */
  readonly invalidatesTags?: readonly string[]
}

/**
 * Kind of a resource operation: `read` (listed in `reads`), `stream` (listed in `streams`), or
 * `write` (every other operation).
 */
export type IResourceOpKind = 'read' | 'write' | 'stream'

/** The relationship graph and any static metadata problems detected while building it. */
export type IGraph = {
  readonly nodes: IGraphNode[]
  readonly edges: IEdge[]
  readonly problems: string[]
}

/** Key of a page node. */
export const nodeKey = (page: string, node: string): string => `node:${page}/${node}`
