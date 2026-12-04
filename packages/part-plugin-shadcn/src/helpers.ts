/** Shared pure types and O(n) helper utilities for `plugins/shadcn/parts/*`. */
import type { definePart, IPartPreviewSpec } from '@migaia/part-host'

/** Visual editor drop constraints for a part inside the Studio canvas. */
export type IEditorDropConstraints = {
  readonly accepts?: readonly string[]
  readonly parents?: readonly string[]
  readonly maxChildren?: number
  readonly nonDroppable?: boolean
}

/** Static editor palette metadata attached to `definePart` configs. */
export type IPartEditorHints = {
  readonly category: string
  readonly title?: string | Readonly<Record<string, string>>
  readonly label: string
  readonly description: string | Readonly<Record<string, string>>
  readonly preview?: IPartPreviewSpec
  readonly examples?: readonly Readonly<Record<string, unknown>>[]
  readonly dropConstraints?: IEditorDropConstraints
}

/** Config input shape accepted by `definePart` plus optional static `editor` hints. */
export type IShadcnPartInput = Omit<Parameters<typeof definePart>[0], 'editor'> & {
  readonly editor?: IPartEditorHints
}

/** Normalized item/option entry shared across menu, list, command, and selection parts. */
export type INamedOption = {
  readonly value: string
  readonly label: string
  readonly href?: string
  readonly description?: string
  readonly shortcut?: string
  readonly group?: string
  readonly disabled?: boolean
  readonly destructive?: boolean
  readonly separator?: boolean
}

/** Raw string or structured item accepted by shadcn list/menu/option parts. */
export type IRawOption = string | Partial<INamedOption>

/** Returns `{ 'data-testid': testId }` when `testId` is provided, otherwise `undefined`. */
export function testIdAttr(
  testId: string | undefined
): { readonly 'data-testid': string } | undefined {
  return testId !== undefined ? { 'data-testid': testId } : undefined
}

/**
 * Value of `key` in a prop lookup table, or `undefined` when the table has no own entry for it.
 * Reading only own keys keeps a prop value such as `constructor` from reaching `Object.prototype`.
 */
export function ownEntry<V>(
  table: Readonly<Record<string, V>>,
  key: string | undefined
): V | undefined {
  return key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined
}

/** Normalizes string or object options in one O(n) pass without sorting or mutation. */
export function normalizeNamedOptions(
  raw: readonly IRawOption[] | undefined
): readonly INamedOption[] {
  /** Normalized option entries accumulated in declaration order. */
  const out: INamedOption[] = []
  if (!raw) return out
  for (let i = 0; i < raw.length; i += 1) {
    /** Raw entry at index `i`. */
    const entry = raw[i]
    if (typeof entry === 'string') {
      out.push({ value: entry, label: entry })
    } else if (entry && typeof entry === 'object') {
      /** Stable option value falling back to label or index. */
      const value = entry.value ?? entry.label ?? String(i)
      /** Visible label falling back to value. */
      const label = entry.label ?? value
      out.push({
        value,
        label,
        href: entry.href,
        description: entry.description,
        shortcut: entry.shortcut,
        group: entry.group,
        disabled: entry.disabled,
        destructive: entry.destructive,
        separator: entry.separator
      })
    }
  }
  return out
}

/** Reads a `data-<attr>` value from the closest ancestor of an event target for 1-level delegation. */
export function readDelegatedAttr(
  target: EventTarget | null,
  attrName: string
): string | undefined {
  if (!(target instanceof Element)) return undefined
  /** Nearest ancestor carrying the requested `data-*` attribute. */
  const el = target.closest(`[data-${attrName}]`)
  if (!(el instanceof HTMLElement)) return undefined
  /** Attribute value when present. */
  const raw = el.getAttribute(`data-${attrName}`)
  return raw !== null ? raw : undefined
}
