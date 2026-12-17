/**
 * Event-chain, behavior, boundary, form, and fragment schema types
 * (`framework/scan-step-types.ts`). Extracted from `framework/scan-types.ts` (and re-exported
 * there) to keep every module under 300 code lines.
 */

import type { IDocumentText } from './define.ts'
import type { ILineCol } from './loc.ts'

/** Keyboard modifier keys accepted by the `exact` modifier and gesture filters. */
export type IModifierKey = 'shift' | 'ctrl' | 'alt' | 'meta'

/** Cardinal swipe/drag direction names. */
export type ISwipeDirection = 'left' | 'right' | 'up' | 'down'

/** Browser-native event sources an event chain can listen to (observers, window, media query). */
export type IObserverSource =
  | 'visible'
  | 'hidden'
  | 'reach-end'
  | 'resize'
  | 'mutate'
  | 'window-resize'
  | 'window-scroll'
  | 'media-query'

/** Prioritized Task Scheduling priority tiers. */
export type ISchedulePriority = 'user-blocking' | 'user-visible' | 'background'

/** Schedule modes a step may wait on. */
export type IScheduleMode =
  | 'sync'
  | 'microtask'
  | 'task'
  | 'frame'
  | 'idle'
  | 'yield'
  | 'transition'

/** Step `schedule` value: a mode or a mode with priority, delay and timeout. */
export type IScheduleSpec =
  | IScheduleMode
  | {
      readonly mode: IScheduleMode
      readonly priority?: ISchedulePriority
      readonly delay?: number
      readonly timeout?: number
    }
import type { IStatePatchOp } from './define.ts'
import type { IBinding, ICondition, IPageNode, IUnitOrigin } from './scan-types.ts'

/** Modifier of an event chain (including `outside`, `exact`, `longpress`, `swipe`, `drag`). */
export type IModifier = {
  readonly use:
    | 'debounce'
    | 'throttle'
    | 'once'
    | 'prevent'
    | 'stop'
    | 'self'
    | 'key'
    | 'outside'
    | 'exact'
    | 'longpress'
    | 'swipe'
    | 'drag'
  readonly ms?: number
  readonly key?: string
  readonly threshold?: number
  readonly direction?: ISwipeDirection
  readonly modifiers?: readonly IModifierKey[]
}

/** Target store field receiving an event step's awaited return value (`into`). */
export type IStepInto = {
  readonly store: string
  readonly select: string
}

/** Error-handling clause attached to an event step (`catch`). */
export type ICatchClause = {
  readonly code?: string
  readonly steps: readonly IStep[]
}

/** Shared control-flow fields supported on any event-chain step. */
export type IStepControlFlow = {
  readonly schedule?: IScheduleSpec
  readonly when?: ICondition
  readonly else?: readonly IStep[]
  readonly into?: IStepInto
  readonly then?: readonly IStep[]
  readonly catch?: readonly ICatchClause[]
}

/** Scroll restoration strategy accepted on page routes and `navigate` steps. */
export type IRouteScrollMode = 'top' | 'preserve' | 'none'

/** Route prefetch trigger strategy accepted on page definitions. */
export type IRoutePrefetchMode = 'intent' | 'render' | 'none'

/** Text shown by a step: a literal string or a message reference written by the editor. */
export type IStepMessage = string | { readonly $t: string }

/**
 * One step of an event chain: effect, store set/patch/dispatch, resource, invalidate, dialog,
 * download, all, transaction, locale, theme, title, clipboard, scrollTo, navigate, or the form
 * steps submitForm, validateForm and setField.
 */
export type IStep = IStepControlFlow &
  (
    | { readonly effect: string; readonly args?: unknown }
    | {
        readonly set: { readonly store: string; readonly select: string }
        readonly value?: unknown
      }
    | { readonly patch: { readonly store: string; readonly ops: readonly IStatePatchOp[] } }
    | {
        readonly dispatch: { readonly store: string; readonly type: string }
        readonly payload?: unknown
      }
    | { readonly resource: string; readonly args?: unknown }
    | { readonly invalidate: readonly string[] }
    | {
        readonly dialog: string
        readonly args?: unknown
        readonly title?: IStepMessage
        readonly message?: IStepMessage
        readonly confirmLabel?: IStepMessage
        readonly cancelLabel?: IStepMessage
      }
    | { readonly locale: string | { readonly $event: true } }
    | { readonly theme: string | { readonly $event: true | string } }
    | { readonly title: unknown }
    | { readonly clipboard: { readonly write?: unknown; readonly read?: true } }
    | {
        readonly scrollTo: {
          readonly top?: number
          readonly left?: number
          readonly behavior?: 'auto' | 'smooth'
        }
      }
    | {
        readonly navigate: unknown
        readonly replace?: boolean
        readonly query?: Readonly<Record<string, unknown>>
        readonly scroll?: IRouteScrollMode
      }
    | {
        readonly download: {
          readonly url?: unknown
          readonly blob?: unknown
          readonly data?: unknown
          readonly mimeType?: string
          readonly resource?: string
          readonly args?: unknown
          readonly filename: unknown
          readonly onProgressStore?: { readonly store: string; readonly select: string }
        }
      }
    /**
     * Validates and submits the nearest ancestor `node.form`; yields `{ ok, values }` or `{ ok:
     * false, errorCount }`.
     */
    | { readonly submitForm: true }
    /**
     * Validates the listed fields of the nearest ancestor `node.form` (at least one) and marks them
     * touched; yields `{ ok: true }` or `{ ok: false, errorCount }`.
     */
    | { readonly validateForm: readonly string[] }
    /**
     * Writes `value` (a literal or any step value binding) into `field` of the nearest form; with
     * `onlyIfPristine` it skips a field the user has edited.
     */
    | {
        readonly setField: {
          readonly field: string
          readonly value: unknown
          readonly onlyIfPristine?: true
        }
      }
    | { readonly all: readonly IStep[] }
    | {
        readonly transaction: {
          readonly stores: readonly string[]
          readonly steps: readonly IStep[]
        }
      }
  )

/** An event chain: optional observer source, dynamic `enabled` flag, modifiers, and ordered steps. */
export type IEventChain = {
  readonly source?: IObserverSource
  readonly options?: {
    readonly threshold?: number
    readonly rootMargin?: string
    readonly query?: string
  }
  readonly enabled?: IBinding | boolean
  readonly modifiers?: readonly IModifier[]
  readonly steps: readonly IStep[]
}

/** Allowed interactive ARIA behavior roles. */
export type IBehaviorRole = 'dialog' | 'popover' | 'menu' | 'tabs' | 'listbox'

/** Dismiss trigger configuration on `IBehaviorSpec` (`true` enables both Esc and outside click). */
export type IBehaviorDismiss = boolean | { readonly esc?: boolean; readonly outside?: boolean }

/** Declarative interactive behavior & derived ARIA layer on a page node. */
export type IBehaviorSpec = {
  readonly role?: IBehaviorRole
  readonly dismiss?: IBehaviorDismiss
  readonly focusTrap?: boolean
  readonly returnFocus?: boolean
  readonly open?: IBinding | boolean
  readonly labelledBy?: string
  readonly describedBy?: string
  readonly controls?: string
  readonly onDismiss?: string | IEventChain
}

/** Node error boundary layer configuration (`boundary`). */
export type IBoundarySpec = {
  readonly fallback?: string
  readonly fallbackText?: IDocumentText
  readonly fallbackTitle?: IDocumentText
  readonly resetLabel?: IDocumentText
  readonly resetOn?: readonly (string | IBinding)[]
}

/** Node-level declarative form controller configuration (`node.form`). */
export type INodeFormSpec = {
  readonly model: string
  readonly engine?: string
  readonly discriminator?: string
  readonly branches?: Readonly<Record<string, readonly string[]>>
  readonly dependencies?: Readonly<Record<string, readonly string[]>>
  readonly leavePrompt?: boolean | string
  /**
   * Record the form edits; whenever the bound value changes the form resets to it (e.g. the
   * selected category).
   */
  readonly values?: IBinding
}

/** Named slot contract declared on a fragment definition (`fragments/*.json`). */
export type IFragmentSlotSpec = {
  readonly required?: boolean
  readonly description?: string
}

/** Shorthand part override accepted inside `node.slots[name]` (`{ part: '<id>', props? }`). */
export type IPartSlotOverride = {
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, IBinding>>
  readonly on?: Readonly<Record<string, string | IEventChain>>
  readonly children?: readonly IPageNode[]
}

/** Declarative composite fragment JSON schema (`fragments/*.json`). */
export type IFragmentDefinition = {
  readonly id: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly slots?: Readonly<Record<string, IFragmentSlotSpec>>
  readonly recursive?: boolean
  readonly maxDepth?: number
  readonly root: IPageNode
}

/** Scanned fragment unit loaded from a project's `fragments/` or a plugin's `fragmentsDir`. */
export type IFragmentUnit = {
  readonly id: string
  readonly localId: string
  readonly source?: string
  readonly origin: IUnitOrigin
  readonly file: string
  readonly path: string
  /** Line and column of every JSON pointer in the fragment file, for exact node locations. */
  readonly pointerLocs?: ReadonlyMap<string, ILineCol>
  readonly definition: IFragmentDefinition
}
