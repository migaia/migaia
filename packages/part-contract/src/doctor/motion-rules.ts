import { MOTION_PRESET_KIND_NAME } from '../extension-kinds.ts'
import { checkMotionFacet, motionPresetRefs, type IMotionFacet } from '../motion.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import { target } from './shared.ts'

/** Both built-in phases. */
const BOTH = ['authored', 'resolved'] as const
/** Facet name the motion rules report under. */
const MOTION_FACET = 'motion'
/** Message key of a preset reference that is not a `motion-preset` definition. */
const PRESET_MISSING = 'motion.preset-exists'

/** Reports every shape problem of the node's motion facet. */
function checkSchema(context: IRuleContext<unknown>): void {
  /** Node and address under check. */
  const { node, address } = target(context)
  if (node.facets?.motion === undefined) return
  for (const problem of checkMotionFacet(node.facets.motion))
    context.report({
      address,
      facet: MOTION_FACET,
      path: problem.path,
      messageKey: problem.messageKey
    })
}

/** Reports preset references that the catalog does not hold as `motion-preset` definitions. */
function checkPresetExists(context: IRuleContext<unknown>): void {
  /** Node and address under check. */
  const { node, address } = target(context)
  /** The node's motion facet; malformed facets are reported by `motion.schema`. */
  const facet = node.facets?.motion
  if (facet === undefined || typeof facet !== 'object' || facet === null) return
  for (const ref of motionPresetRefs(facet as IMotionFacet))
    if (context.catalog.get(ref.id)?.kind !== MOTION_PRESET_KIND_NAME)
      context.report({ address, facet: MOTION_FACET, path: ref.path, messageKey: PRESET_MISSING })
}

/** Motion rules: facet shape and preset existence. */
export const motionRules = [
  defineRule({
    id: 'motion.schema',
    scope: 'part',
    phase: BOTH,
    severity: 'error',
    check: checkSchema
  }),
  defineRule({
    id: PRESET_MISSING,
    scope: 'part',
    phase: BOTH,
    severity: 'error',
    check: checkPresetExists
  })
]
