/**
 * Node-layer form helpers (`form/layers.ts`): Builds canonical bindings for all 10 data sources,
 * exposes read-only behavior-derived ARIA fields, validates typed style hooks, and applies
 * immutable edits across all node layers.
 */
import type {
  IBinding,
  IBoundarySpec,
  ICondition,
  IEventChain,
  IListTemplate,
  INodeFormSpec,
  INodeHook,
  IPage,
  IPageNode,
  IPartConfig,
  IPartSlotOverride
} from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { studioErrorText } from '../text.ts'

/** Fixed compile-time list of all 10 binding sources offered by the data source picker. */
export const BINDING_SOURCE_KINDS = [
  'store',
  'derive',
  'context',
  'resource',
  'route',
  'env',
  'media',
  'hook',
  'field',
  'i18n'
] as const

/** Union of the 10 supported data source kinds in the Studio binding picker. */
export type IBindingSourceKind = (typeof BINDING_SOURCE_KINDS)[number]

/** Selection payload from the data source picker used to build one canonical `IBinding`. */
export type IBindingSourceSelection =
  | {
      readonly kind: 'store'
      readonly store: string
      readonly select: string
      readonly key?: unknown
    }
  | {
      readonly kind: 'derive'
      readonly derive: string
      readonly select?: string
      readonly params?: Readonly<Record<string, unknown>>
    }
  | { readonly kind: 'context'; readonly context: string; readonly field: string }
  | { readonly kind: 'resource'; readonly resource: string; readonly select?: string }
  | { readonly kind: 'route'; readonly route: string | true }
  | { readonly kind: 'env'; readonly env: string }
  | { readonly kind: 'media'; readonly query: string }
  | { readonly kind: 'hook'; readonly hook: string; readonly field?: string }
  | { readonly kind: 'field'; readonly field: string; readonly select?: string }
  | {
      readonly kind: 'i18n'
      readonly key: string
      readonly args?: Readonly<Record<string, unknown>>
    }

/** Fixed compile-time set of ARIA attributes owned by interactive `behavior` specs. */
const BEHAVIOR_DERIVED_ARIA_KEYS: ReadonlySet<string> = new Set([
  'role',
  'aria-modal',
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-expanded',
  'aria-haspopup',
  'aria-selected',
  'aria-checked',
  'aria-pressed'
])

/** Supported layer patch payload covering every editable layer on `IPageNode`. */
export type INodeLayerPatch = {
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, IBinding>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly style?: Readonly<Record<string, string | number>>
  readonly on?: Readonly<Record<string, string | IEventChain>>
  readonly motion?: Readonly<Record<string, unknown>>
  readonly template?: IListTemplate
  readonly when?: ICondition
  readonly hooks?: readonly INodeHook[]
  readonly boundary?: IBoundarySpec
  readonly form?: INodeFormSpec
  readonly context?: string
  readonly slots?: Readonly<Record<string, IPageNode | IPartSlotOverride>>
}

/** One row displayed by the ARIA layer form, flagging behavior-derived read-only entries. */
export type IAriaLayerRow = {
  readonly key: string
  readonly value: unknown
  readonly readOnly: boolean
  readonly source: 'behavior' | 'manual'
}

/** Style hook type name declared on `IPartConfig.styleHooks`. */
export type IStyleHookKind = 'color' | 'length' | 'token' | 'number' | 'string'

/** Validation verdict returned by `validateStyleHookEntry`. */
export type IStyleHookValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string }

/** Regex matching CSS color values (hex, rgb/hsl/oklch functions, `var(--...)`, or CSS keywords). */
const COLOR_PATTERN =
  /^(#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|rgba|hsl|hsla|oklch|lab|lch)\([^)]+\)|var\(--[a-z0-9-]+\)|transparent|currentcolor|[a-z]+)$/i

/** Regex matching CSS lengths (`0`, `12px`, `1.5rem`, `50%`, `var(--...)`). */
const LENGTH_PATTERN = /^(0|-?\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ch|ex)|var\(--[a-z0-9-]+\))$/

/** Regex matching theme token references (`var(--...)` or bare token identifiers). */
const TOKEN_PATTERN = /^(var\(--[a-z0-9-]+\)|--[a-z0-9-]+|[a-z][a-z0-9.-]*)$/

/** Builds a canonical `IBinding` from a 10-source picker selection. */
export function buildBindingFromSource(selection: IBindingSourceSelection): IBinding {
  switch (selection.kind) {
    case 'store':
      return {
        store: selection.store,
        select: selection.select,
        ...(selection.key !== undefined ? { key: selection.key } : {})
      }
    case 'derive':
      return {
        derive: selection.derive,
        ...(selection.select !== undefined ? { select: selection.select } : {}),
        ...(selection.params !== undefined ? { params: selection.params } : {})
      }
    case 'context':
      return { context: selection.context, field: selection.field }
    case 'resource':
      return {
        resource: selection.resource,
        ...(selection.select !== undefined ? { select: selection.select } : {})
      }
    case 'route':
      return { $route: selection.route }
    case 'env':
      return { $env: selection.env }
    case 'media':
      return { $env: `media.${selection.query}` }
    case 'hook':
      return {
        hook: selection.hook,
        ...(selection.field !== undefined ? { field: selection.field } : {})
      }
    case 'field':
      return {
        $field: selection.field,
        ...(selection.select !== undefined ? { select: selection.select } : {})
      }
    case 'i18n':
      return {
        $t: selection.key,
        ...(selection.args !== undefined ? { args: selection.args } : {})
      }
  }
}

/**
 * Returns ARIA rows for `node`, marking behavior-derived keys read-only when `node.behavior`
 * exists.
 */
export function buildAriaLayerRows(node: IPageNode): readonly IAriaLayerRow[] {
  /** Whether the node declares an interactive behavior that derives ARIA attributes. */
  const hasBehavior = node.behavior !== undefined
  /** Ordered ARIA rows emitted for the inspector. */
  const rows: IAriaLayerRow[] = []
  /** Keys already added from `node.behavior` so manual entries are not duplicated. */
  const seen = new Set<string>()

  if (hasBehavior) {
    /** Derived role name coming from the behavior specification. */
    const derivedRole = node.behavior.role
    if (derivedRole !== undefined) {
      seen.add('role')
      rows.push({ key: 'role', value: derivedRole, readOnly: true, source: 'behavior' })
    }
    if (derivedRole === 'dialog') {
      seen.add('aria-modal')
      rows.push({ key: 'aria-modal', value: true, readOnly: true, source: 'behavior' })
    }
  }

  for (const [key, value] of Object.entries(node.aria ?? {})) {
    if (seen.has(key)) continue
    seen.add(key)
    const derived = hasBehavior && BEHAVIOR_DERIVED_ARIA_KEYS.has(key)
    rows.push({ key, value, readOnly: derived, source: derived ? 'behavior' : 'manual' })
  }
  return rows
}

/** Validates a style hook value against its declared `IStyleHookKind`. */
export function validateStyleHookEntry(
  nodeId: string,
  prop: string,
  expected: IStyleHookKind,
  value: string | number
): IStyleHookValidation {
  /** Normalized string view of the style value. */
  const raw = String(value).trim()
  if (expected === 'number') {
    const valid = typeof value === 'number' ? Number.isFinite(value) : /^-?\d+(?:\.\d+)?$/.test(raw)
    return valid
      ? { ok: true }
      : { ok: false, message: studioErrorText.styleTypeMismatch(nodeId, prop, expected, raw) }
  }
  if (expected === 'length') {
    const valid = typeof value === 'number' ? Number.isFinite(value) : LENGTH_PATTERN.test(raw)
    return valid
      ? { ok: true }
      : { ok: false, message: studioErrorText.styleTypeMismatch(nodeId, prop, expected, raw) }
  }
  if (expected === 'color') {
    const valid = typeof value === 'string' && COLOR_PATTERN.test(raw) && !/^\d+$/.test(raw)
    return valid
      ? { ok: true }
      : { ok: false, message: studioErrorText.styleTypeMismatch(nodeId, prop, expected, raw) }
  }
  if (expected === 'token') {
    const valid = typeof value === 'string' && TOKEN_PATTERN.test(raw)
    return valid
      ? { ok: true }
      : { ok: false, message: studioErrorText.styleTypeMismatch(nodeId, prop, expected, raw) }
  }
  return { ok: true }
}

/** Validates `patch` against behavior-derived ARIA locks and `partConfig.styleHooks`. */
function validateNodeLayerPatch(
  target: IPageNode,
  patch: INodeLayerPatch,
  partConfig?: Pick<IPartConfig, 'styleHooks'>
): void {
  if (patch.aria !== undefined && target.behavior !== undefined) {
    for (const key of Object.keys(patch.aria)) {
      if (BEHAVIOR_DERIVED_ARIA_KEYS.has(key)) {
        throw createStudioError(
          PartStudioErrorCode.patchRejected,
          studioErrorText.ariaReadOnly(target.id, key),
          undefined,
          { nodeId: target.id, layer: 'aria', attr: key }
        )
      }
    }
  }
  if (patch.style !== undefined && partConfig?.styleHooks !== undefined) {
    for (const [prop, val] of Object.entries(patch.style)) {
      const hookKind = partConfig.styleHooks[prop]
      if (hookKind === undefined) continue
      const check = validateStyleHookEntry(target.id, prop, hookKind, val)
      if (!check.ok) {
        throw createStudioError(PartStudioErrorCode.patchRejected, check.message, undefined, {
          nodeId: target.id,
          layer: 'style',
          prop,
          expected: hookKind
        })
      }
    }
  }
}

/** Merges `patch` into a matched `IPageNode` across all supported layers. */
function mergeLayerPatch(node: IPageNode, patch: INodeLayerPatch): IPageNode {
  return {
    ...node,
    ...(patch.props !== undefined ? { props: { ...node.props, ...patch.props } } : {}),
    ...(patch.bind !== undefined ? { bind: { ...node.bind, ...patch.bind } } : {}),
    ...(patch.aria !== undefined ? { aria: { ...node.aria, ...patch.aria } } : {}),
    ...(patch.data !== undefined ? { data: { ...node.data, ...patch.data } } : {}),
    ...(patch.style !== undefined ? { style: { ...node.style, ...patch.style } } : {}),
    ...(patch.on !== undefined ? { on: { ...node.on, ...patch.on } } : {}),
    ...(patch.motion !== undefined ? { motion: { ...node.motion, ...patch.motion } } : {}),
    ...(patch.template !== undefined ? { template: patch.template } : {}),
    ...(patch.when !== undefined ? { when: patch.when } : {}),
    ...(patch.hooks !== undefined ? { hooks: patch.hooks } : {}),
    ...(patch.boundary !== undefined ? { boundary: patch.boundary } : {}),
    ...(patch.form !== undefined ? { form: patch.form } : {}),
    ...(patch.context !== undefined ? { context: patch.context } : {}),
    ...(patch.slots !== undefined ? { slots: { ...node.slots, ...patch.slots } } : {})
  }
}

/** Recursively locates `nodeId` in `root`, validates `patch`, and returns the updated tree. */
function patchNodeInTree(
  node: IPageNode,
  nodeId: string,
  patch: INodeLayerPatch,
  partConfig?: Pick<IPartConfig, 'styleHooks'>
): { readonly node: IPageNode; readonly found: boolean } {
  if (node.id === nodeId) {
    validateNodeLayerPatch(node, patch, partConfig)
    return { node: mergeLayerPatch(node, patch), found: true }
  }
  if (!node.children || node.children.length === 0) return { node, found: false }
  let found = false
  const nextChildren: IPageNode[] = []
  for (const child of node.children) {
    const res = patchNodeInTree(child, nodeId, patch, partConfig)
    if (res.found) found = true
    nextChildren.push(res.node)
  }
  return found ? { node: { ...node, children: nextChildren }, found: true } : { node, found: false }
}

/**
 * Edits any combination of node layers on `nodeId` in `page`, throwing coded studio errors on
 * missing nodes, read-only behavior-derived ARIA overwrites, or style hook type mismatches.
 */
export function editNodeLayer(
  page: IPage,
  nodeId: string,
  patch: INodeLayerPatch,
  partConfig?: Pick<IPartConfig, 'styleHooks'>
): IPage {
  /** Result of walking and patching `page.root`. */
  const res = patchNodeInTree(page.root, nodeId, patch, partConfig)
  if (!res.found) {
    throw createStudioError(
      PartStudioErrorCode.addressUnknown,
      studioErrorText.addressUnknown(nodeId),
      undefined,
      { nodeId }
    )
  }
  return { ...page, root: res.node }
}
