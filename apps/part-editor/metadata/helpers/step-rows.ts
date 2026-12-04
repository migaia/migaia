/**
 * Step rows of one event chain, flattened: every step once, in order, the steps of a nested list
 * right after the step that holds it, one indent step deeper and labelled with that list. Lists of
 * `steps` arguments always show; the control-flow lists (`then`, `else`) show while their step's
 * control-flow area is open. Each row carries its fields: the argument controls and, while open,
 * the control-flow fields (`flow`).
 */
import { defineHelper } from '@migaia/part-host'
import { readStepArg, type IStepRecord } from '@migaia/part-plugin-studio'
import { studioMessages } from '../messages/studio.ts'
import { argLabel, FLOW_FIELDS, stepArgs } from './step-fields.ts'
import { stepRow, type IStepEntry, type IStepRowContext } from './step-row.ts'

/** Nested lists shown under `entry`: steps arguments, then open control-flow lists, as entries. */
function childEntries(entry: IStepEntry, open: boolean, ctx: IStepRowContext): IStepEntry[] {
  /** Path of the step. */
  const path = [...entry.listPath, entry.index]
  /** Lists shown, with their labels. */
  const lists: { readonly name: string; readonly label: string }[] = []
  for (const arg of stepArgs(entry.step))
    if (arg.kind === 'steps') lists.push({ name: arg.name, label: argLabel(arg.name, ctx.locale) })
  // Bounded: FLOW_FIELDS is a 6-entry `as const` list.
  for (const field of FLOW_FIELDS)
    if (open && field.kind === 'steps')
      lists.push({ name: field.name, label: studioMessages[ctx.locale][field.label] })
  /** Entries in row order. */
  const out: IStepEntry[] = []
  for (const list of lists) {
    /** Stored list. */
    const steps = readStepArg(entry.step, list.name)
    if (!Array.isArray(steps)) continue
    for (let index = 0; index < steps.length; index += 1) {
      out.push({
        step: steps[index] as IStepRecord,
        listPath: [...path, ...list.name.split('.')],
        index,
        depth: entry.depth + 1,
        listLabel: list.label
      })
    }
  }
  return out
}

/** Rows of the chain steps `steps`, flattened in order; linear in the number of steps. */
export function stepRows(steps: readonly IStepRecord[], ctx: IStepRowContext) {
  /** Rows in order. */
  const rows: ReturnType<typeof stepRow>[] = []
  /** Entries still to visit, the next one last. */
  const stack: IStepEntry[] = []
  for (let index = steps.length - 1; index >= 0; index -= 1)
    stack.push({ step: steps[index]!, listPath: ['steps'], index, depth: 0, listLabel: '' })
  while (stack.length > 0) {
    /** Entry visited now. */
    const entry = stack.pop()!
    /** Row of the entry. */
    const row = stepRow(entry, ctx)
    rows.push(row)
    /** Entries right under it. */
    const children = childEntries(entry, row.moreOpen, ctx)
    for (let index = children.length - 1; index >= 0; index -= 1) stack.push(children[index]!)
  }
  return rows
}

export default defineHelper({})
