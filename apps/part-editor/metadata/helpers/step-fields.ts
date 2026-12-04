/**
 * Fields of one step row: a control per catalog argument of the step, then, while its control-flow
 * area is open, the control-flow fields (`when`, `then`, `else`, `catch`, `into`, `schedule`)
 * marked `flow`.
 */
import {
  defineHelper,
  STEP_ARG_LABELS,
  STEP_CATALOG,
  type IStepArgSpec,
  type IStepText
} from '@migaia/part-host'
import { stepArgTestId, stepTypeOf, type IStepRecord } from '@migaia/part-plugin-studio'
import { studioMessages } from '../messages/studio.ts'
import type { IStepArgContext } from './step-arg-choices.ts'
import { argItem } from './step-arg-items.ts'
import type { IStepPath } from './step-path.ts'

/** Control-flow fields of a step, in order, with their test ids and message keys. */
export const FLOW_FIELDS = [
  { name: 'when', kind: 'value', testId: 'step-when', label: 'stepFlowWhen' },
  { name: 'then', kind: 'steps', testId: 'step-then', label: 'stepFlowThen' },
  { name: 'else', kind: 'steps', testId: 'step-else', label: 'stepFlowElse' },
  { name: 'catch', kind: 'value', testId: 'step-catch', label: 'stepFlowCatch' },
  { name: 'into', kind: 'value', testId: 'step-into', label: 'stepFlowInto' },
  { name: 'schedule', kind: 'value', testId: 'step-schedule', label: 'stepFlowSchedule' }
] as const

/** Localized label of argument `name`, or the name itself. */
export function argLabel(name: string, locale: 'en' | 'zh'): string {
  return (STEP_ARG_LABELS as Readonly<Record<string, IStepText>>)[name]?.[locale] ?? name
}

/** Catalog arguments of `step`. */
export function stepArgs(step: IStepRecord): readonly IStepArgSpec[] {
  /** Catalog type of the step. */
  const type = stepTypeOf(step)
  return type === undefined ? [] : STEP_CATALOG[type].args
}

/** Control-flow field `field` of the step at `path`. */
function flowItem(
  field: (typeof FLOW_FIELDS)[number],
  step: IStepRecord,
  path: IStepPath,
  ctx: IStepArgContext
) {
  return {
    ...argItem(field, step, path, ctx, {
      testId: field.testId,
      label: studioMessages[ctx.locale][field.label]
    }),
    flow: true
  }
}

/** Fields of the step at `path`; the control-flow fields only while `moreOpen`. */
export function stepFields(
  step: IStepRecord,
  path: IStepPath,
  moreOpen: boolean,
  ctx: IStepArgContext
) {
  return [
    ...stepArgs(step).map((arg) => ({
      ...argItem(arg, step, path, ctx, {
        testId: stepArgTestId(arg.name),
        label: argLabel(arg.name, ctx.locale)
      }),
      flow: false
    })),
    // Bounded: FLOW_FIELDS is a 6-entry `as const` list.
    ...(moreOpen ? FLOW_FIELDS.map((field) => flowItem(field, step, path, ctx)) : [])
  ]
}

export default defineHelper({})
