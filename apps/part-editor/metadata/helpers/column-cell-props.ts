/** Reads the JSON cell props typed for a custom DataTable column. */
import { defineHelper } from '@migaia/part-host'
import { readJsonObject, type IJsonObjectReading } from './json-object.ts'

/**
 * Reads typed cell props: blank text clears them, a JSON object sets them, anything else is
 * refused.
 */
export function readCellProps(text: string): IJsonObjectReading {
  /** Text without surrounding spaces. */
  const trimmed = text.trim()
  return trimmed === '' ? { problem: 'none', value: undefined } : readJsonObject(trimmed)
}

/** Text a field shows for saved cell props `value`. */
export function cellPropsText(value: Readonly<Record<string, unknown>> | undefined): string {
  return value === undefined ? '' : JSON.stringify(value)
}

export default defineHelper({})
