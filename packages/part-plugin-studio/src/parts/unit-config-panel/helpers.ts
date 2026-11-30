/** Pure helpers for `StudioUnitConfigPanel` covering all 9 editable unit kinds. */
import type { IUnit } from '../../studio-helpers/types.ts'
import type { IUnitKindEditable } from '../../studio-helpers/types-ext.ts'
import { safeParseJson } from '../../runtime-entry.ts'

/** Compile-time ordered list of all unit kinds editable in `StudioUnitConfigPanel`. */
export const EDITABLE_UNIT_KINDS: readonly IUnitKindEditable[] = [
  'store',
  'derive',
  'resource',
  'effect',
  'errors',
  'context',
  'model',
  'hook',
  'layout'
] as const

/** Filters scanned project units matching `kind` in one O(U) pass. */
export function unitsOfKind(units: readonly IUnit[], kind: IUnitKindEditable): readonly IUnit[] {
  /** Matching units preserving scan order. */
  const out: IUnit[] = []
  for (const unit of units) {
    if (unit.kind === kind) out.push(unit)
  }
  return out
}

/** Formats a unit's editable config literal (stripping the internal `kind` discriminator). */
export function formatUnitConfig(unit: IUnit | undefined): string {
  if (!unit) return '{}'
  /** Copy of the unit config without `kind`. */
  const copy: Record<string, unknown> = { ...unit.config }
  delete copy.kind
  return JSON.stringify(copy, null, 2)
}

/** Parses edited unit config JSON, validating that the result is a plain JSON object. */
export function parseUnitConfigText(
  raw: string
):
  | { readonly ok: true; readonly config: Record<string, unknown> }
  | { readonly ok: false; readonly error: string } {
  /** Parsed JSON result. */
  const parsed = safeParseJson(raw)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  if (typeof parsed.value !== 'object' || parsed.value === null || Array.isArray(parsed.value)) {
    return { ok: false, error: 'Unit config must be a JSON object' }
  }
  /** Clean config object with any `kind` key stripped. */
  const config: Record<string, unknown> = { ...(parsed.value as Record<string, unknown>) }
  delete config.kind
  return { ok: true, config }
}
