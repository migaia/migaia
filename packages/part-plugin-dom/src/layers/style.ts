/**
 * Generation-time style-hook type validator and layer emitter (`layers/style.ts`): Validates
 * `node.style` values against the part's declared `styleHooks` types (`color`, `length`, `token`,
 * `number`, `string`), throwing `DomErrorCode.STYLE_HOOK_TYPE_INVALID` on mismatch.
 */
import type { IPageNode, IPartConfig, IUnit } from '@migaia/part-host'
import type { ILayerEmitter, INodeEmitState, IPageEmitCtx } from '@migaia/part-host/emit'
import { createDomError, DomErrorCode } from '../error-code.ts'
import { domErrorText } from '../text.ts'

/** Allowed value type names declared in `definePart({ styleHooks })`. */
export type IStyleHookValueType = 'color' | 'length' | 'token' | 'number' | 'string'

/** Free-layout placement keys exempt from style-hook type checking. */
const PLACEMENT_KEYS = new Set(['x', 'y', 'w', 'h'])

/** Value validation patterns per style-hook type (fixed 5-entry compile-time table). */
const STYLE_HOOK_PATTERNS: Readonly<Record<IStyleHookValueType, RegExp>> = {
  color: /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklch)\([0-9.,%\s/-]+\)|var\(--[A-Za-z0-9-]+\))$/,
  length: /^(0|-?\d+(\.\d+)?(px|rem|em|%|vh|vw|ch)|var\(--[A-Za-z0-9-]+\))$/,
  token: /^var\(--[A-Za-z0-9-]+\)$/,
  number: /^-?\d+(\.\d+)?$/,
  string: /^[^;{}<>]*$/
}

/** Returns true when `value` conforms to the declared `type` of a part style hook. */
export function isValidStyleHookValue(type: IStyleHookValueType, value: string | number): boolean {
  if (type === 'number') {
    if (typeof value === 'number') return Number.isFinite(value)
    return STYLE_HOOK_PATTERNS.number.test(value.trim())
  }
  if (typeof value === 'number') {
    return type === 'length' ? value === 0 : type === 'string'
  }
  return STYLE_HOOK_PATTERNS[type].test(value.trim())
}

/**
 * Validates every style hook entry on `node.style` against `styleHooks` declared on the part,
 * returning the normalized CSS custom property map (`--<name>: value`). Throws
 * `DomErrorCode.STYLE_HOOK_TYPE_INVALID` when a declared hook receives a value of the wrong type.
 */
export function validateNodeStyleHooks(
  node: IPageNode,
  styleHooks: IPartConfig['styleHooks']
): Readonly<Record<string, string | number>> {
  /** Declared part style hooks table. */
  const hooks = styleHooks ?? {}
  /** Validated inline style properties (mapping declared hooks to CSS custom properties). */
  const resolved: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(node.style ?? {})) {
    if (PLACEMENT_KEYS.has(key)) continue
    /** Declared type for this hook name (with or without leading `--`). */
    const hookType = hooks[key] ?? (key.startsWith('--') ? hooks[key.slice(2)] : undefined)
    if (hookType !== undefined) {
      if (!isValidStyleHookValue(hookType, value)) {
        throw createDomError(
          DomErrorCode.STYLE_HOOK_TYPE_INVALID,
          domErrorText.styleHookTypeInvalid(node.id, key, hookType, String(value)),
          undefined,
          { nodeId: node.id, hook: key, expected: hookType, actual: value }
        )
      }
      /** Normalized CSS custom property name for this style hook. */
      const cssVar = key.startsWith('--') ? key : `--${key}`
      resolved[cssVar] = value
    } else {
      resolved[key] = value
    }
  }
  return resolved
}

/**
 * Generation-time `ILayerEmitter` enforcing style hook value types against
 * `part.config.styleHooks`.
 */
export const styleLayerEmitter: ILayerEmitter = {
  name: 'dom-style',
  emit(_ctx: IPageEmitCtx, _state: INodeEmitState, node: IPageNode, part: IUnit): void {
    if (part.config.kind !== 'part' || part.config.styleHooks === undefined) return
    validateNodeStyleHooks(node, part.config.styleHooks)
  }
}
