/** Named entries a row form edits, read from a unit config. */
import { defineHelper } from '@migaia/part-host'
import { isHookFormKind, UNIT_FORM_ENTRIES, type IUnitFormKind } from './unit-form-kinds.ts'

/**
 * Named entries of `config` for a form kind; a missing or broken record reads as empty. A hook
 * value declared by its type alone (`size: 'number'`) reads as `{ type: 'number' }`.
 */
export function unitFormEntries(
  kind: IUnitFormKind,
  config: Readonly<Record<string, unknown>>
): Readonly<Record<string, Readonly<Record<string, unknown>>>> {
  /** Value under the kind's entries key. */
  const entries = config[UNIT_FORM_ENTRIES[kind]]
  if (entries === null || typeof entries !== 'object' || Array.isArray(entries)) return {}
  if (!isHookFormKind(kind))
    return entries as Readonly<Record<string, Readonly<Record<string, unknown>>>>
  /** Entries with shorthand types spelled out. */
  const spelled: Record<string, Readonly<Record<string, unknown>>> = {}
  for (const [name, entry] of Object.entries(entries))
    spelled[name] = typeof entry === 'string' ? { type: entry } : (entry as Record<string, unknown>)
  return spelled
}

export default defineHelper({})
