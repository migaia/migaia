/** Public data shapes of the part contract. Everything here is plain, serializable data. */

import type { IStepSchedule } from './state-schedule.ts'
import type { IFieldBehavior, IModelBody, IResourceBehavior } from './data.ts'
import type { IMotionFacet } from './motion.ts'
import type { IArgValue, ICondition, IValueRef } from './binding.ts'
import type { EditorControl, MaterialCategory } from './editor-hints.ts'
import type { IStoreSource } from './state-source.ts'
import type { HookType, IHookUse, SubscriptionConcurrency } from './hooks.ts'
import type { IPartStateDeclaration } from './part-state.ts'
import type { IBoundaryLayer } from './app-shell.ts'

/** A part address such as `orders/button#0` or `orders/items/status@item:12`. */
export type IPartAddress = string

/**
 * Blueprint document: an identified, versioned tree of part nodes. `title` (1–200 code points, or a
 * value reference) is written to the document title by the host; checked by `blueprint.title`.
 */
export type IBlueprint = {
  readonly id: string
  readonly version: number
  readonly root: IPartNode
  readonly title?: string | IValueRef
}

/** One part instance in a blueprint. `tag` references a part definition as `name@major`. */
export type IPartNode = {
  readonly tag: string
  readonly id?: string
  readonly facets?: IPartFacets
  readonly children?: readonly IPartNode[]
  readonly template?: IPartTemplate
  /**
   * Condition rendering: when the condition is falsy the node and its subtree are not rendered and
   * their events are not subscribed. Leaves may not be `$event`, `$origin`, `$previous` or
   * `$error`.
   */
  readonly when?: ICondition
  /** Form binding: the node edits the input of `form.effect`, with state under `form.state`. */
  readonly form?: IFormBinding
  /**
   * Ordered hook layer: the React renderer calls each hook in array order on every render. Items
   * carry no `when`; conditional hooks live on a child node with `when`.
   */
  readonly hooks?: readonly IHookUse[]
  /** Part state declaration: reducer id and initial fields. */
  readonly state?: IPartStateDeclaration
  /**
   * Error boundary layer: the fallback fragment shown when the subtree fails to render and the
   * value references whose change resets it. Without it the renderer's default fallback applies.
   */
  readonly boundary?: IBoundaryLayer
  /**
   * Expansion marker set by `expandFragments` on the root that replaced a fragment usage; holds the
   * fragment id. Authors never write it. The address index uses it to address inserted slot nodes.
   */
  readonly $fragment?: string
  /**
   * Expansion marker set by `expandFragments` on each node inserted for a `{ $slot }` placeholder;
   * holds the slot name. Such a node keeps its authored address `<usage>/slot.<name>/<segment>`.
   */
  readonly $slotOf?: string
}

/**
 * Repeated subtree of a template host. `items` is a `{ $state }` binding or a literal array of item
 * objects; `itemKey` names the item field whose value becomes the instance key in `…@item:<key>`
 * addresses. Inside `node`, `{ $item: 'field' }` reads a field of the current item.
 */
export type IPartTemplate = {
  readonly itemKey: string
  readonly items?: unknown
  readonly node: IPartNode
  /**
   * Virtual scrolling: renderers render only visible items of fixed `itemHeight` pixels plus
   * `overscan` items (default 3) on each side. Item addresses exist only for rendered items.
   */
  readonly virtual?: { readonly itemHeight: number; readonly overscan?: number }
}

/**
 * Form binding of a node. `effect` runs on the declared `submit` event with `args` (default `{
 * $state: '<state>.values' }`); `state` holds `{ values, saved, issues }`; `initial` is the saved
 * value source; `fields` limits the shown top-level fields; `guard` registers unsaved changes with
 * the leave guards; `version` overrides the `expectedVersion` source.
 */
export type IFormBinding = {
  readonly effect: string
  readonly state: string
  readonly initial?: IValueRef
  readonly fields?: readonly string[]
  readonly guard?: boolean
  readonly version?: IValueRef
  readonly args?: IArgValue
}

/** Configuration groups of a node. Values may be literals or binding objects such as `{ $state }`. */
export type IPartFacets = {
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly props?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly style?: Readonly<Record<string, unknown>>
  readonly slots?: Readonly<Record<string, readonly IPartNode[]>>
  readonly events?: Readonly<Record<string, IEventSubscription>>
  /** Animations of the node per trigger; played by the renderer's motion feature. */
  readonly motion?: IMotionFacet
}

/** Semantic layer names; the only declaration of the level domain across the platform. */
export const LayerLevel = {
  base: 'base',
  sticky: 'sticky',
  dropdown: 'dropdown',
  overlay: 'overlay',
  modal: 'modal',
  toast: 'toast'
} as const

/** One semantic layer name. */
export type LayerLevel = keyof typeof LayerLevel

/** WAI-ARIA Authoring Practices pattern names a part may claim. */
export type IApgPattern =
  | 'listbox'
  | 'menu'
  | 'menubar'
  | 'tabs'
  | 'radio-group'
  | 'toolbar'
  | 'tree'
  | 'dialog'
  | 'alertdialog'
  | 'disclosure'
  | 'accordion'
  | 'combobox'
  | 'slider'
  | 'switch'
  | 'checkbox'

/** How one aria attribute is derived: from a state name, or as a relation to another address. */
export type IAriaDerivation = { readonly fromState: string } | { readonly relation: IPartAddress }

/** Landmark a layout region renders as; `LandmarkElement` maps each to its HTML element. */
export type ILandmark =
  | 'banner'
  | 'navigation'
  | 'main'
  | 'complementary'
  | 'contentinfo'
  | 'region'

/**
 * One region of a layout, which is also a slot of the layout part. `size.default` is a pixel
 * number, `auto` or `<n>fr`; `min` and `max` are pixels. A resizable region needs a pixel default
 * inside `[min, max]`. `collapseBelow` is the layout container width in pixels under which the
 * region collapses into a drawer; it needs a `label` and is not allowed on `main`. `scroll`
 * defaults to true.
 */
export type ILayoutRegion = {
  readonly name: string
  readonly landmark: ILandmark
  readonly label?: string
  /**
   * The user may collapse and expand the region at any time. Needs a `label`, is not allowed on
   * `main` and excludes `collapseBelow`.
   */
  readonly collapsible?: boolean
  readonly size?: {
    readonly default: string | number
    readonly min?: number
    readonly max?: number
  }
  readonly resizable?: boolean
  readonly collapseBelow?: number
  readonly scroll?: boolean
}

/**
 * Layout behaviour group: regions in display order along `direction`. Exactly one region is `main`.
 * `skipLink` (default true) asks the outermost layout to render a skip-to-main link.
 */
export type ILayoutBehavior = {
  readonly direction: 'row' | 'column'
  readonly regions: readonly ILayoutRegion[]
  readonly skipLink?: boolean
  /**
   * The layout is placed inside another layout's region (usually its `main`), so it needs no `main`
   * of its own; at most one is allowed.
   */
  readonly nested?: boolean
}

/**
 * Behaviour groups of a part definition: semantics, aria, focus, keyboard, states, dismissal,
 * layer, layout, resource, field.
 */
export type IBehavior = {
  readonly semantics?: {
    readonly element?: string
    readonly role?: string
    readonly pattern?: IApgPattern
  }
  readonly aria?: Readonly<Record<string, IAriaDerivation>>
  readonly focus?: {
    readonly stops?: number
    readonly mode?: 'roving' | 'activedescendant'
    readonly initial?: string
    readonly restore?: boolean
    readonly trap?: boolean
  }
  readonly keyboard?: Readonly<Record<string, string>>
  readonly rtlMirror?: boolean
  readonly states?: {
    readonly names: readonly string[]
    readonly openState?: string
    readonly openChange?: string
  }
  readonly dismiss?: {
    readonly escape?: boolean
    readonly outside?: boolean
    readonly blur?: boolean
  }
  readonly layer?: 'top' | LayerLevel
  readonly managedBy?: 'host' | 'component'
  readonly layout?: ILayoutBehavior
  readonly resource?: IResourceBehavior
  readonly field?: IFieldBehavior
}

/** Declaration of an event a part emits. */
export type IEventDeclaration = {
  readonly kind: 'dom' | 'custom' | 'component'
  readonly bubbles?: boolean
  readonly composed?: boolean
  readonly cancelable?: boolean
  readonly detail?: IJsonSchema
  readonly reason?: readonly string[]
  /** The event detail is `{ files: readonly IFileRef[] }`; such a declaration writes no `detail`. */
  readonly files?: true
}

/** Serializable part of one file carried by a `files` event; the byte handle is runtime-only. */
export type IFileRef = { readonly name: string; readonly type: string; readonly size: number }

/**
 * One step of a subscription chain: an effect id, an optional condition and optional arguments.
 * Chains have one level; steps carry no `then` or `catch`.
 */
export type IChainStep = {
  readonly handler: string
  readonly when?: ICondition
  readonly args?: IArgValue
  /** When the step starts; omitted means `sync`. Literals only. */
  readonly schedule?: IStepSchedule
}

/**
 * State written to a subscription's `into` path: `{ pending: true }` while the effect runs, then
 * the result or the error.
 */
export type ISubscriptionRun =
  | { readonly pending: true }
  | { readonly pending: false; readonly result: unknown }
  | {
      readonly pending: false
      readonly error: {
        readonly code?: string
        readonly message: string
        readonly issues?: unknown
      }
    }

/**
 * Subscription to an event in a blueprint; `handler` is an effect id. The events record key may be
 * shorthand: `click.once.capture.outside` is event `click` with native options `once` and `capture`
 * and modifier `outside@1`. `native` listens for the DOM event of that name on the part's root
 * element instead of the component callback.
 */
export type IEventSubscription = {
  readonly handler: string
  readonly filter?: Readonly<Record<string, unknown>>
  readonly modifiers?: readonly IModifierRef[]
  readonly capture?: boolean
  readonly once?: boolean
  readonly passive?: boolean
  readonly native?: boolean
  readonly sync?: boolean
  /**
   * Options of an event-source subscription (for example `{ threshold: 0.5 }` for `visible`);
   * checked against the source's `options` schema by `events.source-options`.
   */
  readonly options?: Readonly<Record<string, unknown>>
  /** Effect arguments evaluated at dispatch: literals, value references and `$merge`. */
  readonly args?: IArgValue
  /** State path receiving the run state (`ISubscriptionRun`). */
  readonly into?: string
  /** Subscription-level condition; when falsy the handler and the chain do not run. */
  readonly when?: ICondition
  /** Steps run in order after the handler succeeds. */
  readonly then?: readonly IChainStep[]
  /**
   * Step, or ordered steps, run when the handler or a `then` step fails; every step may read
   * `$error`. A catch step carries no `then` or `catch` of its own; a failure inside the catch
   * steps is reported and not caught again.
   */
  readonly catch?: IChainStep | readonly IChainStep[]
  /** Source of `expectedVersion` for a generated write effect whose meta carries `version`. */
  readonly version?: IValueRef
  /** Run policy of this subscription per node instance; omitted means `parallel`. */
  readonly concurrency?: SubscriptionConcurrency
  /** When the handler step starts; omitted means `sync`. */
  readonly schedule?: IStepSchedule
  /**
   * Name of a `react.transition@1` hook on this node or an ancestor: the chain's `part` state
   * writes commit inside that hook's `startTransition`.
   */
  readonly transition?: string
}

/** Reference to a modifier: its `name@major` id, or the id with arguments. */
export type IModifierRef = string | { readonly id: string; readonly args?: unknown }

/** A placeholder inside a fragment subtree replaced by the usage's parameter of that name. */
export type IPropPlaceholder = { readonly $prop: string }

/** Reusable subtree carried by a `fragment` descriptor; `slots` names its `{ $slot }` placeholders. */
export type IFragmentBody = { readonly node: IPartNode; readonly slots?: readonly string[] }

/**
 * Content rule of a named slot. `accepts` lists part names without major; `categories` lists
 * allowed material categories.
 */
export type ISlotDeclaration = {
  readonly accepts?: readonly string[]
  readonly categories?: readonly MaterialCategory[]
  readonly max?: number
  readonly interactive?: boolean
}

/** Value type of a style hook. */
export type IStyleHookType = 'color' | 'length' | 'token' | 'number' | 'string'

/** A JSON Schema object as stored in the catalog. */
export type IJsonSchema = Readonly<Record<string, unknown>>

/**
 * Event kinds a modifier may apply to. A modifier applies to component callbacks only when it lists
 * `component`.
 */
export type IModifierEventKind = 'dom' | 'custom' | 'component'

/** Control hint of one prop path in the editor; `accept` lists MIME patterns of asset controls. */
export type IEditorControlHint = {
  readonly control: EditorControl
  readonly options?: readonly string[]
  readonly language?: string
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly accept?: readonly string[]
}

/** One descriptor example: `node` for parts and fragments, `usage` (a JSON value) otherwise. */
export type IEditorExample = {
  readonly title: string
  readonly description?: string
  readonly node?: IPartNode
  readonly usage?: unknown
}

/**
 * Drop constraints of a part: `root` (`only` page root, `never` root), allowed `parents` (part
 * names without major), allowed `slots` (slot or layout region names) and `children: false` when
 * the part takes no children.
 */
export type IEditorDrop = {
  readonly root?: 'only' | 'never'
  readonly parents?: readonly string[]
  readonly slots?: readonly string[]
  readonly children?: boolean
}

/** One resource command a resource exposes to the editor. */
export type IEditorResourceCommand = { readonly args?: IJsonSchema; readonly permission?: string }

/**
 * Typed editor hints of a descriptor. `validateDescriptor` rejects keys outside these thirteen;
 * plugins put other editor data in namespaced `meta` keys.
 */
export type IEditorHints = {
  readonly variants?: Readonly<Record<string, readonly string[]>>
  readonly order?: readonly string[]
  readonly defaults?: Readonly<Record<string, unknown>>
  readonly result?: IJsonSchema
  readonly commands?: Readonly<Record<string, IEditorResourceCommand>>
  readonly category?: MaterialCategory
  readonly subcategory?: string
  readonly icon?: string
  readonly keywords?: readonly string[]
  readonly examples?: readonly IEditorExample[]
  readonly controls?: Readonly<Record<string, IEditorControlHint>>
  readonly drop?: IEditorDrop
  readonly preview?: IPartNode
}

/** Fields shared by every catalog descriptor. Part-only fields are optional on the same shape. */
export type IDescriptor = {
  readonly kind: string
  readonly id: string
  readonly title?: string
  readonly description?: string
  readonly targets?: readonly string[]
  readonly args?: IJsonSchema
  readonly meta?: Readonly<Record<string, unknown>>
  readonly reads?: readonly string[]
  readonly writes?: readonly string[]
  readonly after?: readonly string[]
  readonly phase?: 'config' | 'runtime'
  readonly pure?: boolean
  readonly status?: 'active' | 'deprecated'
  readonly replacedBy?: string
  readonly editor?: IEditorHints
  readonly tier?: 'page' | 'restricted' | 'isolated'
  /**
   * Part budgets: `size` in bytes of the part's built module (checked by `partom manifest
   * --budgets`) and `render` in milliseconds of median mount time (checked by `partom doctor
   * --rendered`). Both positive finite numbers.
   */
  readonly budget?: { readonly size?: number; readonly render?: number }
  /**
   * Derive and hook only: `compute` (or the hook) may return a promise; bindings then read a `{
   * status, data, error }` snapshot.
   */
  readonly async?: boolean
  /** Derive only: cache policy (`false`, or keyed by the named args with an optional ttl in ms). */
  readonly cache?: false | { readonly key?: readonly string[]; readonly ttl?: number }
  /** Derive and hook only: names of the Feature dependencies, for the editor. */
  readonly deps?: readonly string[]
  readonly behavior?: IBehavior
  readonly events?: Readonly<Record<string, IEventDeclaration>>
  readonly slots?: Readonly<Record<string, ISlotDeclaration>>
  readonly styleHooks?: Readonly<Record<string, IStyleHookType>>
  /** Modifier only: event kinds the modifier applies to. */
  readonly eventKinds?: readonly IModifierEventKind[]
  /** Modifier only: whether the modifier moves the listener (for example to the document). */
  readonly placement?: boolean
  /** Fragment only: the reusable subtree. */
  readonly fragment?: IFragmentBody
  /** Model only: field schema, key, display hints and relations. */
  readonly model?: IModelBody
  /** Hook only: descriptive category; omitted means `custom`. Never read at runtime. */
  readonly type?: HookType
  /** Hook only: JSON Schema of the result (non-function fields `$hook` reads). */
  readonly result?: IJsonSchema
  /** Hook only: action names `part.hook.call@1` may call, with their argument schemas. */
  readonly actions?: Readonly<Record<string, IJsonSchema>>
  /** Messages only: default locale tag of this namespace. */
  readonly default?: string
  /** Messages only: declared locale tags of this namespace. */
  readonly locales?: readonly string[]
  /** Messages only: message keys of the default locale catalog. */
  readonly keys?: readonly string[]
}

/** Validation schema of an extension kind: required field names beyond the common ones. */
export type IKindSchema = { readonly required?: readonly string[] }

/**
 * One state namespace a host knows: `page`, `section` and `part` (the default store, no schema) or
 * a store a plugin registered, with the JSON Schema converted from its Standard Schema input.
 * `source` is the namespace's source class (`page`/`section` `context`, `part` `signals`, an
 * external store what it declared).
 */
export type IStoreDescriptor = {
  readonly namespace: string
  readonly source: IStoreSource
  readonly schema?: IJsonSchema
}

/** Read-only catalog view the rule engine consults. */
export type ICatalogView = {
  get(id: string): IDescriptor | undefined
  majors(name: string): readonly number[]
  writesFor(tag: string): readonly string[]
  /** Every current descriptor in registration order. */
  all(): Iterable<IDescriptor>
  /**
   * State namespaces of the host this view belongs to. Only a host catalog implements it; offline
   * views (`descriptorView`, test catalogs) leave it out, so namespace registration is checked only
   * where the host's registrations are known.
   */
  stores?(): readonly IStoreDescriptor[]
}

/**
 * One JSON Patch operation, used for issue fixes and blueprint patches. Only `add`, `remove`,
 * `replace` and `move` are supported; `applyPatch` rejects any other op with PATCH_OP_UNSUPPORTED.
 */
export type IJsonPatchOperation =
  | { readonly op: 'add' | 'replace'; readonly path: string; readonly value: unknown }
  | { readonly op: 'remove'; readonly path: string }
  | { readonly op: 'move'; readonly from: string; readonly path: string }

/** A problem found by a rule. `cause` holds a thrown error for `RULE_FAILED`. */
export type IIssue = {
  readonly address: IPartAddress
  readonly facet: string
  readonly path: string
  readonly code: string
  readonly rule: string
  readonly messageKey: string
  readonly severity: 'error' | 'warning'
  readonly basis?: string
  readonly fix?: readonly IJsonPatchOperation[]
  readonly cause?: unknown
}
