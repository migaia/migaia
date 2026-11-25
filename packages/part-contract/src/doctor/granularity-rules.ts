/** Part granularity rules: every part is a primitive with a bounded configuration surface. */
import { PART_PROPS_LIMIT } from '../part-granularity.ts'
import { isRecord } from '../record.ts'
import { defineRule, type IRuleContext } from '../rules.ts'
import { partOf, target } from './shared.ts'

/** Reports nodes whose part declares more than `PART_PROPS_LIMIT` top-level props. */
function checkPropsSize(context: IRuleContext<unknown>): void {
  /** Node under check. */
  const { node, address } = target(context)
  /** Top-level properties of the part's args schema. */
  const properties = partOf(context, node)?.args?.properties
  if (isRecord(properties) && Object.keys(properties).length > PART_PROPS_LIMIT)
    context.report({ address, facet: 'tag', path: '', messageKey: 'part.props-size' })
}

/** Granularity rules; one rule. */
export const granularityRules = [
  defineRule({
    id: 'part.props-size',
    scope: 'part',
    phase: ['authored', 'resolved'],
    severity: 'error',
    check: checkPropsSize
  })
]
