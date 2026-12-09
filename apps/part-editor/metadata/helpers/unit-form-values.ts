/** Values of the Data tab row form: column text as the config stores it, and back. */
import { defineHelper } from '@migaia/part-host'
import type { IUnitFormField, IUnitFormKind } from './unit-form-kinds.ts'

/** Entries of comma-separated `text`, trimmed, empty ones dropped. */
function commaList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/** Word that puts a transition's condition after its target step in the flow form. */
const FLOW_WHEN = ' when '

/** Flow transitions from `to when derive` entries of comma-separated `text`. */
function flowTransitions(text: string): readonly { readonly to: string; readonly when?: string }[] {
  return commaList(text).map((entry) => {
    /** Position of the condition word. */
    const at = entry.indexOf(FLOW_WHEN)
    if (at < 0) return { to: entry }
    return { to: entry.slice(0, at).trim(), when: entry.slice(at + FLOW_WHEN.length).trim() }
  })
}

/** Transitions of a flow step as the form shows them: `to when derive`, comma-separated. */
export function flowTransitionsText(next: unknown): string {
  if (!Array.isArray(next)) return ''
  return next
    .map((t: { readonly to?: unknown; readonly when?: unknown }) =>
      typeof t?.when === 'string' && t.when !== ''
        ? `${String(t.to)}${FLOW_WHEN}${t.when}`
        : String(t?.to ?? '')
    )
    .join(', ')
}

/**
 * Column value as the config stores it: lists (enum options, flow Features) split from
 * comma-separated text, and a flow step's next steps read as transitions.
 */
export function storedColumnValue(
  field: IUnitFormField,
  value: unknown,
  kind?: IUnitFormKind
): unknown {
  if (field === 'flag') return value === true
  if (kind === 'flow' && field === 'text') return flowTransitions(String(value))
  if (field !== 'extra') return String(value)
  return commaList(String(value))
}

export default defineHelper({})
