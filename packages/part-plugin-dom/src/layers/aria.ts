/**
 * Generation-time ARIA derivation and override guard (`layers/aria.ts`): Derives `role` and
 * `aria-*` attributes from `node.behavior`, rejects any explicit `node.aria` attempt to override a
 * behavior-derived attribute with `DomErrorCode.ARIA_DERIVED_OVERRIDE`, and applies ARIA state
 * attributes to DOM elements.
 */
import type { IBehaviorSpec, IPageNode } from '@migaia/part-host'
import type { ILayerEmitter, INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import { createDomError, DomErrorCode } from '../error-code.ts'
import { domErrorText } from '../text.ts'

/**
 * Derives canonical `role` and `aria-*` attributes from a node's `behavior` specification.
 * Behavior-derived attributes are authoritative and read-only to explicit `node.aria`.
 */
export function deriveBehaviorAria(
  behavior: IBehaviorSpec | undefined
): Readonly<Record<string, unknown>> {
  if (behavior === undefined) return {}
  /** Derived ARIA and landmark attribute map. */
  const derived: Record<string, unknown> = {}
  if (behavior.role !== undefined) {
    derived.role = behavior.role
    if (behavior.role === 'dialog') derived['aria-modal'] = true
  }
  if (behavior.labelledBy !== undefined) derived['aria-labelledby'] = behavior.labelledBy
  if (behavior.describedBy !== undefined) derived['aria-describedby'] = behavior.describedBy
  if (behavior.controls !== undefined) derived['aria-controls'] = behavior.controls
  if (behavior.open !== undefined) derived['aria-expanded'] = behavior.open
  return derived
}

/**
 * Validates that explicit `node.aria` does not attempt to override any attribute derived from
 * `node.behavior`. Returns the merged attribute map on success, or throws
 * `DomErrorCode.ARIA_DERIVED_OVERRIDE` at generation time.
 */
export function validateNodeAria(node: IPageNode): Readonly<Record<string, unknown>> {
  /** Authoritative attributes derived from `node.behavior`. */
  const derived = deriveBehaviorAria(node.behavior)
  /** Merged ARIA attributes preserving derived keys and non-conflicting explicit keys. */
  const merged: Record<string, unknown> = { ...derived }
  for (const [key, value] of Object.entries(node.aria ?? {})) {
    /** Canonical attribute name (`role` or `aria-<key>`). */
    const attrName = key === 'role' || key.startsWith('aria-') ? key : `aria-${key}`
    if (attrName in derived) {
      throw createDomError(
        DomErrorCode.ARIA_DERIVED_OVERRIDE,
        domErrorText.ariaDerivedOverride(node.id, attrName),
        undefined,
        { nodeId: node.id, attr: attrName }
      )
    }
    merged[attrName] = value
  }
  return merged
}

/**
 * Applies ARIA and `role` attributes to a DOM element: booleans serialize as `'true'`/`'false'`,
 * `undefined`/`null` removes the attribute.
 */
export function applyAriaAttributes(
  element: Element,
  attrs: Readonly<Record<string, unknown>>
): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) {
      element.removeAttribute(name)
    } else if (typeof value === 'boolean') {
      element.setAttribute(name, value ? 'true' : 'false')
    } else {
      element.setAttribute(name, String(value))
    }
  }
}

/**
 * Generation-time `ILayerEmitter` enforcing derived ARIA immutability and seeding
 * `state.extraAttrs` from `node.behavior`.
 */
export const ariaLayerEmitter: ILayerEmitter = {
  name: 'dom-aria',
  emit(_ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    /** Validated derived + explicit ARIA attributes (throws on derived override). */
    const derived = deriveBehaviorAria(node.behavior)
    validateNodeAria(node)
    for (const [key, value] of Object.entries(derived)) {
      state.extraAttrs.set(key, value)
    }
  }
}
