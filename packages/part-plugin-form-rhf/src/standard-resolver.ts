/**
 * Standard Schema v1 resolver for `react-hook-form` (`@migaia/part-plugin-form-rhf`). Validates the
 * whole record with the schema's `~standard.validate` (sync or async) and maps each issue to an RHF
 * field error at its path; the first issue per path wins.
 */
import type { IStandardSchemaIssue, IStandardSchemaV1 } from '@migaia/part-runtime'
import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form'

/** One issue path segment: a key, or a `{ key }` wrapper as some schema libraries emit. */
type IPathSegment = NonNullable<IStandardSchemaIssue['path']>[number]

/** Reads the property key of one issue path segment. */
function segmentKey(segment: IPathSegment): string {
  return typeof segment === 'object' && segment !== null ? String(segment.key) : String(segment)
}

/** Writes `message` at the issue path inside `errors` unless an earlier issue already claimed it. */
function placeIssue(errors: Record<string, unknown>, issue: IStandardSchemaIssue): void {
  /** Path keys; a root-level issue is stored under `root`. */
  const keys =
    issue.path === undefined || issue.path.length === 0 ? ['root'] : issue.path.map(segmentKey)
  /** Object receiving the next key while walking the path. */
  let target = errors
  for (let i = 0; i < keys.length - 1; i += 1) {
    const next = target[keys[i]]
    if (next === undefined || typeof next !== 'object' || next === null) target[keys[i]] = {}
    target = target[keys[i]] as Record<string, unknown>
  }
  /** Leaf key that holds the field error. */
  const leaf = keys[keys.length - 1]
  if (target[leaf] === undefined) target[leaf] = { type: 'validation', message: issue.message }
}

/** Builds an RHF resolver backed by a Standard Schema v1 validator. */
export function createStandardSchemaResolver<T extends FieldValues>(
  schema: IStandardSchemaV1
): Resolver<T> {
  return async (values) => {
    /** Schema outcome for the full record. */
    const result = await schema['~standard'].validate(values)
    if (result.issues === undefined) return { values: result.value as T, errors: {} }
    /** Nested RHF error tree keyed by issue paths. */
    const errors: Record<string, unknown> = {}
    for (const issue of result.issues) placeIssue(errors, issue)
    return { values: {}, errors: errors as FieldErrors<T> }
  }
}
