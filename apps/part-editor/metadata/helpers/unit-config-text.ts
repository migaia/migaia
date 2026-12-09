/** Config text the Data tab unit config editor shows for the chosen unit. */
import { defineHelper } from '@migaia/part-host'
import type { IUnitConfigDraft, IUnitText } from '../stores/ui.ts'
import type { IUnit } from '../types.ts'

/** The chosen unit of a kind, the units of that kind, and the config text shown for the unit. */
export type IUnitConfigChoice = {
  readonly units: readonly IUnit[]
  readonly unit: IUnit | undefined
  readonly text: string
}

/** Config of `unit` as the editor shows it: formatted JSON without the `kind` field. */
export function formatUnitConfig(unit: IUnit): string {
  /** Config fields the author edits. */
  const { kind: _kind, ...config } = (unit.config ?? {}) as Record<string, unknown>
  return JSON.stringify(config, null, 2)
}

/**
 * Picks unit `unitId` of `kind` (else the first of the kind) and its text: the text typed for that
 * unit when `draft` names it, else its saved config.
 */
export function chooseUnitConfig(
  allUnits: readonly IUnit[],
  kind: string,
  unitId: string,
  draft: IUnitConfigDraft
): IUnitConfigChoice {
  /** Units of the chosen kind, in scan order. */
  const units = allUnits.filter((unit) => unit.kind === kind)
  /** Chosen unit, else the first of the kind. */
  const unit = units.find((u) => u.id === unitId) ?? units[0]
  if (unit === undefined) return { units, unit, text: '' }
  /** True when the typed text belongs to this unit. */
  const typed = draft.kind === kind && draft.id === unit.id
  return { units, unit, text: typed ? draft.text : formatUnitConfig(unit) }
}

/** Text of `note` when it is about unit `kind`:`id`, else empty. */
export function unitTextFor(note: IUnitText | undefined, kind: string, id: string): string {
  return note !== undefined && note.kind === kind && note.id === id ? note.text : ''
}

export default defineHelper({})
