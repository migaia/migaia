/** Reads the JSON cell props typed for a custom DataTable column. */
import { defineHelper } from '@migaia/part-host'

/** Why typed cell props cannot be written: `none` when they can, else the refusal kind. */
export type ICellPropsProblem = 'none' | 'notObject' | 'invalid'

/** Typed cell props as read: the object they stand for, or why they cannot be written. */
export type ICellPropsReading = {
  readonly problem: ICellPropsProblem
  /** Cell props the text writes; undefined clears them. */
  readonly value: Readonly<Record<string, unknown>> | undefined
}

/** Parses `text` as JSON, or returns `invalid` when it is not JSON. */
function parseJson(text: string): { readonly ok: boolean; readonly value: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    // Not a fault: broken JSON is the state of text being typed, shown as a refusal.
    return { ok: false, value: undefined }
  }
}

/**
 * Reads typed cell props: blank text clears them, a JSON object sets them, anything else is
 * refused.
 */
export function readCellProps(text: string): ICellPropsReading {
  /** Text without surrounding spaces. */
  const trimmed = text.trim()
  if (trimmed === '') return { problem: 'none', value: undefined }
  /** Parsed text. */
  const parsed = parseJson(trimmed)
  if (!parsed.ok) return { problem: 'invalid', value: undefined }
  if (parsed.value === null || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    return { problem: 'notObject', value: undefined }
  }
  return { problem: 'none', value: parsed.value as Record<string, unknown> }
}

/** Text a field shows for saved cell props `value`. */
export function cellPropsText(value: Readonly<Record<string, unknown>> | undefined): string {
  return value === undefined ? '' : JSON.stringify(value)
}

export default defineHelper({})
