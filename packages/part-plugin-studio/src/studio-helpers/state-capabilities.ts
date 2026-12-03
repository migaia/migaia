/**
 * Capability-driven derivation of supported interaction states and read-only implicit ARIA roles
 * from a part's declared contract (zero part-id branching).
 */
import { NodeStateName } from '@migaia/part-host'
import type { INode } from '../helpers/types.ts'

/** Ordered canonical list of all interaction states supported by the metadata schema. */
const ALL_STATES: readonly NodeStateName[] = ['hover', 'focus', 'disabled', 'loading', 'empty']

/**
 * Derives which interaction state tabs a part supports from its declared `states`, `props`, and
 * `events` contract (never branches on part ids).
 */
export function resolveSupportedStates(partConfig: unknown): readonly NodeStateName[] {
  const cfg = (partConfig ?? {}) as {
    readonly states?: readonly string[]
    readonly editor?: { readonly states?: readonly string[] }
    readonly props?: Readonly<Record<string, unknown>>
    readonly events?: readonly string[]
  }
  const declared = cfg.states ?? cfg.editor?.states
  if (Array.isArray(declared) && declared.length > 0) {
    const allowed = new Set(declared)
    const filtered = ALL_STATES.filter((st) => allowed.has(st))
    if (filtered.length > 0) return filtered
  }
  const props = cfg.props ?? {}
  const events = new Set(cfg.events ?? [])
  const out: NodeStateName[] = ['hover']
  const interactive =
    events.size > 0 ||
    'disabled' in props ||
    'value' in props ||
    'checked' in props ||
    'href' in props ||
    'to' in props
  if (interactive) out.push('focus')
  if (
    'disabled' in props ||
    events.has('press') ||
    events.has('click') ||
    events.has('change') ||
    events.has('submit')
  ) {
    out.push('disabled')
  }
  if (
    'loading' in props ||
    'rows' in props ||
    'source' in props ||
    'items' in props ||
    'data' in props
  ) {
    out.push('loading')
  }
  if (
    'emptyText' in props ||
    'rows' in props ||
    'source' in props ||
    'items' in props ||
    'data' in props
  ) {
    out.push('empty')
  }
  return out
}

/**
 * Derives the read-only implicit ARIA role for display in the Accessibility section from the node's
 * declared `aria.role` or part capability shape (zero part-id branching).
 */
export function resolveDerivedAriaRole(partConfig: unknown, node: INode): string {
  if (typeof node.aria?.role === 'string' && node.aria.role.trim() !== '') {
    return node.aria.role.trim()
  }
  const cfg = (partConfig ?? {}) as {
    readonly container?: boolean
    readonly props?: Readonly<Record<string, unknown>>
    readonly events?: readonly string[]
  }
  const props = cfg.props ?? {}
  const events = new Set(cfg.events ?? [])
  if ('columns' in props && ('rows' in props || 'source' in props)) return 'table'
  if ('href' in props && typeof node.props?.href === 'string' && node.props.href.length > 0) {
    return 'link'
  }
  if ('to' in props) return 'link'
  if ('checked' in props) return 'switch'
  if ('options' in props && events.has('change')) return 'combobox'
  if ('value' in props && events.has('change')) return 'textbox'
  if (events.has('press') || events.has('click')) return 'button'
  if (cfg.container === true) return 'region'
  return ''
}
