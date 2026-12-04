/**
 * Unit list arguments of a step (several effect, resource or store ids): the chips of the chosen
 * ids, labelled by unit title and removable, and the units still offered for adding.
 */
import { defineHelper } from '@migaia/part-host'
import { unitLabel, unitsFor, type IStepArgContext } from './step-arg-choices.ts'
import type { IStepPath } from './step-path.ts'

/** True for an argument kind that names project units. */
export function isUnitKind(kind: string): boolean {
  return kind === 'effect' || kind === 'resource' || kind === 'store'
}

/** Units of `kind` not chosen yet, as add choices. */
export function addChoices(ids: readonly string[], ctx: IStepArgContext, kind: string) {
  /** Chosen ids. */
  const chosen = new Set(ids)
  return unitsFor(ctx, kind)
    .filter((unit) => !chosen.has(unit.id))
    .map((unit) => ({ value: unit.id, label: unitLabel(unit, ctx.locale) }))
}

/** Chips of the ids chosen in a multiple unit argument, each removable. */
export function unitChips(
  ids: readonly string[],
  ctx: IStepArgContext,
  arg: { readonly name: string; readonly kind: string },
  path: IStepPath
) {
  /** Units by id, for chip labels. */
  const units = new Map(unitsFor(ctx, arg.kind).map((unit) => [unit.id, unit]))
  return ids.map((id) => {
    /** Unit of the id, if the project has it. */
    const unit = units.get(id)
    return {
      key: id,
      id,
      text: `${unit === undefined ? id : unitLabel(unit, ctx.locale)} ×`,
      event: ctx.event,
      path,
      name: arg.name
    }
  })
}

export default defineHelper({})
