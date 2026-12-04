/** Reads JSON text typed into an editor field that must hold one object. */
import { defineHelper } from '@migaia/part-host'

/** Why typed text is not an object: `none` when it is, else the refusal kind. */
export type IJsonObjectProblem = 'none' | 'notObject' | 'invalid'

/** Typed text as read: the object it stands for, or why it is not one. */
export type IJsonObjectReading = {
  readonly problem: IJsonObjectProblem
  /** The object; undefined unless `problem` is `none`. */
  readonly value: Readonly<Record<string, unknown>> | undefined
}

/** Parses `text` as JSON; `ok` is false when it is not JSON. */
function parseJson(text: string): { readonly ok: boolean; readonly value: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    // Not a fault: broken JSON is the state of text being typed, shown as a refusal.
    return { ok: false, value: undefined }
  }
}

/** Reads `text` as one JSON object, or says it is not JSON or not an object. */
export function readJsonObject(text: string): IJsonObjectReading {
  /** Parsed text. */
  const parsed = parseJson(text)
  if (!parsed.ok) return { problem: 'invalid', value: undefined }
  if (parsed.value === null || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    return { problem: 'notObject', value: undefined }
  }
  return { problem: 'none', value: parsed.value as Record<string, unknown> }
}

export default defineHelper({})
