/** Pure helpers of form bindings: dirtiness and issue grouping. */
import { isRecord } from './record.ts'

/** Deep equality of JSON values; each value is visited once. */
function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false
    for (let index = 0; index < left.length; index += 1)
      if (!sameJson(left[index], right[index])) return false
    return true
  }
  if (!isRecord(left) || !isRecord(right)) return false
  /** Keys of the left object. */
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  for (const key of keys)
    if (!Object.hasOwn(right, key) || !sameJson(left[key], right[key])) return false
  return true
}

/** True when a form state's `values` differ from its `saved` values; linear in their size. */
export function formDirty(state: unknown): boolean {
  if (!isRecord(state)) return false
  return !sameJson(state.values, state.saved)
}

/** Issue messages grouped by top-level field (the first `.`-segment of each path), in order. */
export function issuesByField(
  issues: readonly { readonly path: string; readonly message?: string }[]
): Readonly<Record<string, readonly string[]>> {
  /** Groups under construction. */
  const groups: Record<string, string[]> = {}
  for (const issue of issues) {
    /** Top-level field of the path. */
    const field = issue.path.split('.')[0] as string
    ;(groups[field] ??= []).push(issue.message ?? '')
  }
  return groups
}
