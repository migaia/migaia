/** Per-block records of the preset form: the typed texts and the refusals of the last apply. */
import { defineHelper } from '@migaia/part-host'

/** `record` without `key`; returns `record` itself when it has no such key. */
export function withoutKey(
  record: Readonly<Record<string, string>>,
  key: string
): Readonly<Record<string, string>> {
  if (!(key in record)) return record
  /** Copy that drops `key`. */
  const next = { ...record }
  delete next[key]
  return next
}

export default defineHelper({})
