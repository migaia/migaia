/**
 * Node patch of one step edit: computed from the chain as the page holds it when the write runs, so
 * an edit never writes back an older chain; a dropped step only moves inside its own list.
 */
import { defineHelper } from '@migaia/part-host'
import {
  addChainModifier,
  newStep,
  removeChainModifier,
  stepListKey,
  updateChainModifierMs,
  type IStepRecord,
  type IStepUnitDefaults
} from '@migaia/part-plugin-studio'
import type { IChain, INodePatch } from '../types.ts'
import { chosenIds, stepWithArg, withoutStep } from './step-chain-ops.ts'
import type { IStepEdit } from './step-edit-ops.ts'
import { valueAt, withValueAt } from './step-path.ts'
import { argValue } from './step-values.ts'

/** Chain after `edit`; undefined removes the chain, null leaves it unchanged. */
function editedChain(
  edit: IStepEdit,
  chain: IChain,
  ids: IStepUnitDefaults
): IChain | undefined | null {
  if (edit.op === 'modifier-add') return addChainModifier(chain, edit.use)
  if (edit.op === 'modifier-ms')
    return updateChainModifierMs(chain, edit.index, Number(edit.text) || 0)
  if (edit.op === 'modifier-remove') return removeChainModifier(chain, edit.index)
  if (edit.op === 'step-add') {
    /** List the step is added to. */
    const list = valueAt(chain, edit.path)
    return withValueAt(chain, edit.path, [
      ...(Array.isArray(list) ? list : []),
      newStep(edit.type, ids)
    ]) as IChain
  }
  if (edit.op === 'step-remove')
    return withoutStep(chain, edit.path.slice(0, -1), Number(edit.path.at(-1)))
  if (edit.op === 'step-drop') return null
  if (edit.op === 'step-arg')
    return stepWithArg(chain, edit.path, edit.name, argValue(edit.kind, edit.raw))
  /** Step whose list argument changes. */
  const step = valueAt(chain, edit.path)
  if (step === null || typeof step !== 'object') return null
  /** Ids chosen so far. */
  const chosen = chosenIds(step as IStepRecord, edit.name)
  if (edit.op === 'step-arg-drop')
    return stepWithArg(
      chain,
      edit.path,
      edit.name,
      chosen.filter((id) => id !== edit.id)
    )
  if (edit.id === '' || chosen.includes(edit.id)) return null
  return stepWithArg(chain, edit.path, edit.name, [...chosen, edit.id])
}

/** Move of a dropped step: only from the same list of the same chain, and only to another row. */
function dropMove(edit: IStepEdit & { readonly op: 'step-drop' }): INodePatch | undefined {
  /** Separator of `<list key>|<index>`. */
  const bar = edit.data.lastIndexOf('|')
  /** Index the step is dragged from. */
  const from = Number(edit.data.slice(bar + 1))
  if (bar < 0 || edit.data.slice(0, bar) !== stepListKey(edit.event, edit.path)) return undefined
  if (!Number.isInteger(from) || from === edit.to) return undefined
  return {
    op: 'event-step-move',
    event: edit.event,
    path: edit.path,
    from,
    to: edit.to,
    immediate: true
  }
}

/**
 * Node patch of `edit` on `chain` (undefined while the event has none), new steps taking the unit
 * ids `ids`; undefined when the edit writes nothing.
 */
export function normalizeStepEdit(
  edit: IStepEdit,
  chain: IChain | undefined,
  ids: IStepUnitDefaults
): INodePatch | undefined {
  if (edit.op === 'step-drop') return dropMove(edit)
  /** Chain after the edit. */
  const next = editedChain(edit, chain ?? { steps: [] }, ids)
  if (next === null) return undefined
  return { op: 'event-chain', event: edit.event, chain: next, immediate: true }
}

export default defineHelper({})
