/**
 * Pure type-only domain definitions for Part Studio (`import type` ONLY; never imported at
 * runtime).
 */
import type { DragEvent, MouseEvent, RefObject } from 'react'
import type {
  ILocalizedText,
  INodeResponsiveSpec,
  INodeStateSpec,
  IResourceOpKind,
  ITypeShape,
  NodeStateName
} from '@migaia/part-host'

/** A prop or aria binding to a store, derive, context, resource, hook, or i18n key. */
export type IBinding =
  | { readonly store: string; readonly select: string }
  | { readonly derive: string; readonly select?: string }
  | { readonly context: string; readonly field: string }
  | { readonly resource: string; readonly select?: string }
  | { readonly hook: string; readonly field?: string }
  | { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> }

/** A row-item binding inside a template subtree. */
export type IItemBinding = { readonly $item: string | true }

/** One DataTable column in editor drafts. */
export type IColumn = {
  field: string
  header: string
  format?: 'text' | 'money' | 'badge' | 'date' | 'button' | 'custom'
  align?: 'left' | 'right' | 'center'
  label?: string
  action?: string
  cell?: string
  cellProps?: Record<string, unknown>
  template?: INode
}

/** Modifier of an event chain. */
export type IModifier = {
  use: 'debounce' | 'throttle' | 'once' | 'prevent' | 'stop' | 'self' | 'key'
  ms?: number
  key?: string
}

/**
 * One step of an event chain. The three shapes the chain editor builds by hand are spelled out;
 * every other step type of the part-host step catalog is an open record keyed by its discriminant.
 */
export type IStep =
  | { effect: string; args?: unknown; schedule?: string }
  | { set: { store: string; select: string }; value?: unknown; schedule?: string }
  | { locale: string | { $event: true }; schedule?: string }
  | Readonly<Record<string, unknown>>

/** Ordered event chain. */
export type IChain = { modifiers?: IModifier[]; steps: IStep[]; when?: unknown }

/** Error boundary layer configuration on a page node. */
export type IBoundarySpec = {
  fallback?: string
  fallbackText?: string
  fallbackTitle?: string
  resetLabel?: string
  resetOn?: readonly (string | IBinding)[]
}

/** One editable node in a page tree or column template subtree. */
export type INode = {
  id: string
  part: string
  props?: Record<string, unknown>
  bind?: Record<string, IBinding>
  on?: Record<string, string | IChain>
  aria?: Record<string, unknown>
  data?: Record<string, unknown>
  style?: Record<string, string | number>
  className?: string
  responsive?: Readonly<Record<string, INodeResponsiveSpec>>
  states?: Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>
  context?: string
  /** Fragment this node instantiates; the instance props merge onto the fragment root. */
  fragment?: string
  /** Nodes placed in the named slots the part or fragment declares, one node per slot. */
  slots?: Readonly<Record<string, INode>>
  boundary?: IBoundarySpec
  motion?: Record<string, unknown>
  hooks?: readonly Record<string, unknown>[]
  form?: Record<string, unknown>
  when?: unknown
  /** End-user agent declaration: the events an agent may trigger and the sentence it reads. */
  agent?: { events: readonly string[]; describe?: string | { readonly $t: string } }
  /** Layout layer: container settings or the grid cell of a custom layout region. */
  layout?: Record<string, unknown>
  template?: {
    rows: IBinding
    itemKey?: string
    rowSubscribe?: boolean
    virtual?: { itemHeight: number; overscan?: number; height?: number }
  }
  children?: INode[]
}

/** One page draft. */
export type IPage = { id: string; path?: string; onMount?: string; root: INode }

/** One unit from `/__part/state`. */
export type IUnit = {
  readonly kind: string
  readonly id: string
  readonly path: string
  readonly origin?: 'project' | 'library' | 'plugin'
  readonly source?: string
  readonly config: any
}

/** One relationship graph edge. */
export type IEdge = {
  readonly from: string
  readonly to: string
  readonly type: string
  readonly label?: string
}

/** One project summary returned by `/__part/projects` and `/__part/state`. */
export type IProjectSummary = {
  readonly id: string
  readonly org: string
  readonly project: string
  readonly title: string
  readonly isStudio: boolean
  readonly previewUrl: string
  readonly readOnly?: boolean
}

/** Response payload of `GET /__part/projects`. */
export type IProjectsResponse = {
  readonly projects: readonly IProjectSummary[]
  readonly defaultProject: string
}

/** Full state snapshot returned by `/__part/state`. */
export type IState = {
  readonly project?: string
  readonly tenant?: string
  readonly workspace?: string
  readonly title?: string
  readonly readOnly?: boolean
  readonly previewUrl?: string
  readonly projects?: readonly IProjectSummary[]
  readonly error?: string
  readonly graph: {
    readonly nodes: readonly {
      readonly key: string
      readonly kind: string
      readonly id: string
      readonly path: string
      readonly material?: string
      readonly title?: ILocalizedText
      readonly description?: ILocalizedText
    }[]
    readonly edges: readonly IEdge[]
  }
  readonly pages: readonly IPage[]
  readonly units: readonly IUnit[]
  readonly storeShapes: Readonly<Record<string, readonly string[]>>
  /** Type shapes of store, derive, resource and model units, keyed `<kind>:<id>`. */
  readonly unitTypes?: Readonly<Record<string, ITypeShape>>
  /** Scanned fragments of the project and its plugins. */
  readonly fragments?: readonly IStateFragment[]
  /** Router engine named by the project config; absent when it names none. */
  readonly router?: string
  /** Router engines the project's plugins register. */
  readonly routers?: readonly string[]
  /** Request controller named by the project config; absent when it names none (fetch is used). */
  readonly http?: string
  /** Request controllers the project can switch to: built-in fetch and xhr, then plugin ones. */
  readonly httpFeatures?: readonly string[]
  /** Catalog revision the state was read at (hosted editor only; absent in local dev). */
  readonly rev?: number
}

/** One scanned fragment as the dev server reports it. */
export type IStateFragment = {
  readonly id: string
  /** Where the fragment file lives: the project, or a library or plugin package. */
  readonly origin?: 'project' | 'library' | 'plugin'
  readonly path?: string
  /** Fragment file content: title, parameters (`props` map), slots and root tree. */
  readonly definition: {
    readonly id?: string
    readonly title?: ILocalizedText
    readonly props?: Readonly<Record<string, string>>
    readonly root?: INode
  }
}

/** Overlay box geometry relative to the canvas container. */
export type IOverlayBox = {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** Drop target preview hint shown while dragging from the palette. */
export type IDropHint = { readonly box: IOverlayBox; readonly label: string }

/** Geometry and label for one highlight box. */
export type IHighlightRect = {
  readonly id: string
  readonly part: string
  readonly box: IOverlayBox
}

/** Snapshot emitted whenever the selected or hovered node box moves or clears. */
export type IHighlightSnapshot = {
  readonly selected?: IHighlightRect
  readonly hovered?: IHighlightRect
}

/** Drag guide line geometry. */
export type IGuide = { readonly axis: 'x' | 'y'; readonly at: number }

/** Context props synced from `StudioCanvas` into `useCanvasOverlay`. */
export type ICanvasOverlayContext = {
  readonly selected?: string
  readonly hovered?: string
  readonly page?: IPage
  readonly units?: readonly IUnit[]
  readonly dragPart?: string
  readonly onSelect?: (detail: { id?: string; scroll?: boolean }) => void
  readonly onHover?: (id: string) => void
  readonly onDropPart?: (detail: {
    partId: string
    parentId: string
    at?: { x: number; y: number }
  }) => void
  readonly onMoveFree?: (detail: { id: string; x: number; y: number }) => void
  readonly onPaint?: () => void
}

/** Controller handle returned by `useCanvasOverlay` and bound to `StudioCanvas`. */
export type ICanvasOverlayApi = {
  readonly iframeRef: RefObject<HTMLIFrameElement | null>
  readonly highlights: IHighlightSnapshot
  readonly dropHint: IDropHint | undefined
  readonly guides: readonly IGuide[]
  readonly sync: (ctx: ICanvasOverlayContext) => void
  readonly onIframeLoad: () => void
  readonly onOverlayMove: (event: MouseEvent<HTMLDivElement>) => void
  readonly onOverlayDown: (event: MouseEvent<HTMLDivElement>) => void
  readonly onOverlayUp: () => void
  readonly onOverlayLeave: () => void
  readonly onDragOver: (event: DragEvent<HTMLDivElement>) => void
  readonly onDragLeave: () => void
  readonly onDrop: (event: DragEvent<HTMLDivElement>) => void
}

/** Result of locating a node in a page tree (including inside column templates). */
export type ILocatedNode = {
  readonly node: INode
  readonly parent?: INode
  readonly ownerTable?: INode
  readonly columnIndex?: number
}

/** Write status surfaced in the toolbar. */
export type IWriteStatus = {
  readonly phase: 'idle' | 'writing' | 'saved' | 'error'
  readonly error?: string
  readonly lastWriteMs?: number
  readonly paintMs?: number
}

/** Result returned by `dev-server.writePage`. */
export type IWritePageResult = {
  readonly ok: boolean
  readonly coalesced?: boolean
  readonly lastWriteMs?: number
  readonly error?: string
}

/** Supported structured patches for the currently selected node. */
export type INodePatch =
  | {
      readonly op: 'prop'
      readonly name: string
      readonly value: unknown
      readonly immediate?: boolean
    }
  | {
      readonly op: 'bind'
      readonly name: string
      readonly binding: IBinding | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'aria'
      readonly name: string
      readonly value: unknown
      readonly immediate?: boolean
    }
  | { readonly op: 'remove-aria'; readonly name: string; readonly immediate?: boolean }
  | {
      readonly op: 'style'
      readonly name: string
      readonly value: string | number | undefined
      readonly immediate?: boolean
    }
  | { readonly op: 'context'; readonly value: string | undefined; readonly immediate?: boolean }
  | { readonly op: 'columns'; readonly columns: IColumn[]; readonly immediate?: boolean }
  | { readonly op: 'column-add'; readonly immediate?: boolean }
  | {
      readonly op: 'column-update'
      readonly index: number
      readonly patch: Partial<IColumn>
      readonly clearCustom?: boolean
      readonly immediate?: boolean
    }
  | {
      readonly op: 'column-move'
      readonly index: number
      readonly delta: number
      readonly immediate?: boolean
    }
  | { readonly op: 'column-remove'; readonly index: number; readonly immediate?: boolean }
  | { readonly op: 'infer-columns'; readonly immediate?: boolean }
  | {
      readonly op: 'event-chain'
      readonly event: string
      readonly chain: IChain | undefined
      readonly immediate?: boolean
    }
  | {
      /** Moves step `from` of the list at `path` (from the chain of `event`) to index `to`. */
      readonly op: 'event-step-move'
      readonly event: string
      readonly path: readonly (string | number)[]
      readonly from: number
      readonly to: number
      readonly immediate?: boolean
    }
  | {
      readonly op: 'boundary'
      readonly boundary: IBoundarySpec | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'motion'
      readonly value: Record<string, unknown> | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'hooks'
      readonly value: readonly Record<string, unknown>[] | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'form'
      readonly value: Record<string, unknown> | undefined
      readonly immediate?: boolean
    }
  | { readonly op: 'when'; readonly value: unknown; readonly immediate?: boolean }
  /** Sets the end-user agent declaration of the node, or removes it when `value` is `undefined`. */
  | {
      readonly op: 'agent'
      readonly value: INode['agent'] | undefined
      readonly immediate?: boolean
    }
  /**
   * Sets the context unit the node provides to its subtree, or removes it when `value` is
   * `undefined`.
   */
  | {
      readonly op: 'context'
      readonly value: string | undefined
      readonly immediate?: boolean
    }
  /** Sets one `data-*` entry of the node, or removes it when `value` is `undefined`. */
  | {
      readonly op: 'data'
      readonly name: string
      readonly value: string | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'template'
      readonly value: INode['template'] | undefined
      readonly immediate?: boolean
    }
  | {
      readonly op: 'chain-when'
      readonly event: string
      readonly value: unknown
      readonly immediate?: boolean
    }
  | {
      readonly op: 'i18n-text'
      /** A node prop or aria text, or a step text argument (with its event and step path). */
      readonly kind: 'prop' | 'aria' | 'step'
      readonly name: string
      readonly event?: string
      readonly path?: readonly (string | number)[]
      readonly key?: string
      readonly zh: string
      readonly en: string
      readonly immediate?: boolean
      /**
       * True when the text comes from the prop row or step text draft, which is marked committed
       * after the write.
       */
      readonly draft?: boolean
    }

/** Select option entry `{ value, label }`. */
export type ISelectOption = { readonly value: string; readonly label: string }

/** Derived row model for one prop field in the inspector. */
export type IPropFieldRow = {
  readonly name: string
  readonly type: string
  readonly options?: readonly string[]
  readonly bound?: IBinding
  readonly boundKey: string
  readonly rawValue: unknown
  readonly isItem: boolean
  readonly itemField: string
}

/** Derived row model for one `aria` or `style` entry in the inspector. */
export type ILayerKvRow = {
  readonly kind: 'aria' | 'style'
  readonly key: string
  readonly label: string
  readonly isBinding: boolean
  readonly displayValue: string
}

/** One free placement field of the selected node: its axis (`x`, `y`, `w` or `h`) and stored value. */
export type IFreeBoxRow = {
  readonly axis: string
  /** Stored value as text; empty when the node has none. */
  readonly value: string
}

/** Text style of a palette part label: inherit for a declared title, mono for a raw part id. */
export type IPaletteLabelVariant = 'inherit' | 'mono'

/** One palette item. */
export type IPaletteItem = {
  readonly id: string
  readonly isCell: boolean
  readonly badge: string
  readonly materialUrl?: string
  readonly label?: string
  readonly hasTitle?: boolean
  readonly category?: string
  readonly description?: string
  readonly propNames?: readonly string[]
  readonly isContainer?: boolean
  /**
   * Part this one is used inside: the outermost of its declared preview parents. The palette lists
   * the part under that parent's row instead of beside it. Absent for a free-standing part.
   */
  readonly owner?: string
  /** Text style of the label: plain for a titled part, monospace for a raw part id. */
  readonly labelVariant?: IPaletteLabelVariant
}

/** Store card view model. */
export type IStoreCardItem = {
  readonly id: string
  readonly title?: string
  readonly path: string
  readonly testid: string
  readonly scope: string
  readonly persist:
    | { readonly storage: string; readonly key?: string; readonly version?: number }
    | undefined
  /** True while the store is persisted; drives the persist switch. */
  readonly persistOn: boolean
  readonly fields: readonly string[]
  readonly config: any
  /** Export the store's reducer runs, or empty when it has none. */
  readonly reducer: string
  /** Stored actions as text (`add: id, qty; clear:`). */
  readonly actionsStored: string
  /** Actions shown in the card: the typed text over the stored one. */
  readonly actionsText: string
}

/** Resource data-source row view model. */
export type ISourceItem = {
  readonly id: string
  readonly title?: string
  readonly resource: string
  readonly op: string
  /** Operation kind: `read`, `write` or `stream`; rows show it next to the operation. */
  readonly opKind?: IResourceOpKind
  readonly path: string
  readonly testid: string
}

/** Derive row view model. */
export type IDeriveItem = {
  readonly id: string
  readonly title?: string
  readonly path: string
  readonly reads: readonly string[]
}

/** One selectable graph target. */
export type IGraphTargetOption = { readonly value: string; readonly label: string }
