/**
 * One step row of an event chain: its key, list and drag payload, its catalog title, indent and
 * list label, its effect tools, whether its control-flow area is open, and its fields (argument
 * controls, then the control-flow fields while open).
 */
import { defineHelper, STEP_CATALOG } from '@migaia/part-host'
import { stepTypeOf, type IStepRecord } from '@migaia/part-plugin-studio'
import type { IStepArgContext } from './step-arg-choices.ts'
import { stepFields } from './step-fields.ts'
import { stepKey, type IStepPath } from './step-path.ts'

/** What the rows of one chain share. */
export type IStepRowContext = IStepArgContext & {
  /** Row keys of the open control-flow areas. */
  readonly more: ReadonlySet<string>
  /** Source links of the project effects, by effect id. */
  readonly effectSources: ReadonlyMap<string, string>
}

/** One step waiting to become a row. */
export type IStepEntry = {
  readonly step: IStepRecord
  readonly listPath: IStepPath
  readonly index: number
  readonly depth: number
  readonly listLabel: string
}

/** Row of `entry`. */
export function stepRow(entry: IStepEntry, ctx: IStepRowContext) {
  /** Path of the step. */
  const path = [...entry.listPath, entry.index]
  /** Key of the row, also its control-flow area key. */
  const key = stepKey(ctx.event, path)
  /** True while the control-flow area is open. */
  const moreOpen = ctx.more.has(key)
  /** Catalog type of the step. */
  const type = stepTypeOf(entry.step)
  /** Effect id of an effect step. */
  const effectId =
    type === 'effect' && typeof entry.step.effect === 'string' ? entry.step.effect : ''
  /** Source link of the effect. */
  const sourceUrl = ctx.effectSources.get(effectId) ?? ''
  return {
    key,
    event: ctx.event,
    path,
    listPath: entry.listPath,
    listKey: stepKey(ctx.event, entry.listPath),
    index: entry.index,
    dragPayload: `${stepKey(ctx.event, entry.listPath)}|${entry.index}`,
    type: type ?? '',
    title: type === undefined ? '' : STEP_CATALOG[type].title[ctx.locale],
    indent: Array.from({ length: entry.depth }, (_, step) => ({ key: String(step) })),
    listLabel: entry.listLabel,
    hasListLabel: entry.listLabel !== '',
    isEffect: type === 'effect',
    effectId,
    hasEffect: effectId !== '',
    sourceUrl,
    hasSource: sourceUrl !== '',
    moreOpen,
    fields: stepFields(entry.step, path, moreOpen, ctx)
  }
}

export default defineHelper({})
