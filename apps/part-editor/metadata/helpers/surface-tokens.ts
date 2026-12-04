/**
 * Radius and shadow steps of the appearance section. A step is a static utility class on the node
 * (`rounded-*`, `shadow-*`), so generated output carries no inline style.
 */
import { defineHelper } from '@migaia/part-host'

/** Theme scale steps offered for both selects, largest last; `none` removes the surface. */
export const SURFACE_STEPS = ['sm', 'md', 'lg', 'xl', 'none'] as const

/** Utility class prefix of each surface property. */
const SURFACE_PREFIX = { radius: 'rounded', shadow: 'shadow' } as const

/** Surface property a select edits. */
export type ISurfaceProperty = keyof typeof SURFACE_PREFIX

/** True when `token` sets a scale step of the utility `prefix`. */
function isStepToken(token: string, prefix: string): boolean {
  return (
    token.startsWith(prefix) &&
    (SURFACE_STEPS as readonly string[]).includes(token.slice(prefix.length))
  )
}

/** Step of `property` in a class list, or empty when none is set. */
export function surfaceStep(className: string, property: ISurfaceProperty): string {
  /** Utility prefix with its separator. */
  const prefix = `${SURFACE_PREFIX[property]}-`
  /** First token setting a step. */
  const token = className.split(/\s+/).find((part) => isStepToken(part, prefix))
  return token === undefined ? '' : token.slice(prefix.length)
}

/** Class list with the `property` step replaced by `step`. */
export function withSurfaceStep(
  className: string,
  property: ISurfaceProperty,
  step: string
): string {
  /** Utility prefix with its separator. */
  const prefix = `${SURFACE_PREFIX[property]}-`
  /** Tokens kept from the current list. */
  const kept = className.split(/\s+/).filter((token) => token !== '' && !isStepToken(token, prefix))
  return [...kept, `${prefix}${step}`].join(' ')
}

export default defineHelper({})
