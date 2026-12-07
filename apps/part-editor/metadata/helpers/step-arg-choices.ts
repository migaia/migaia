/**
 * What the argument controls of one chain share, the units a unit argument offers, and the select
 * choices of a step argument: the project units of a unit argument, the fields of the store chosen
 * next to a store field argument, or the options of an enum argument; "none" comes first, and a
 * stored value the choices lack is kept as a choice so the select still shows it.
 */
import { defineHelper, resolvePartDisplayInfo, type IStepArgSpec } from '@migaia/part-host'
import { optionLabel, readStepArg, type IStepRecord } from '@migaia/part-plugin-studio'
import { studioMessages } from '../messages/studio.ts'
import type { IStepInputDraft, ITextDraft } from '../stores/ui.ts'
import type { IUnit } from '../types.ts'
import type { IStepListContext } from './step-lists.ts'
import { operationChoices } from './step-resource-ops.ts'
import { ARG_NONE } from './step-values.ts'

/** What the argument controls of one chain share. */
export type IStepArgContext = IStepListContext & {
  readonly nodeId: string
  readonly effects: readonly IUnit[]
  readonly stores: readonly IUnit[]
  readonly resources: readonly IUnit[]
  readonly messageUnits: readonly IUnit[]
  readonly storeShapes: Readonly<Record<string, readonly string[]>>
  readonly textDraft: ITextDraft
  readonly inputDraft: IStepInputDraft
}

/** Units an argument of `kind` chooses from. */
export function unitsFor(ctx: IStepArgContext, kind: string): readonly IUnit[] {
  if (kind === 'effect') return ctx.effects
  if (kind === 'resource') return ctx.resources
  return ctx.stores
}

/** Localized title of a unit, its id when it has none. */
export function unitLabel(unit: IUnit, locale: 'en' | 'zh'): string {
  return resolvePartDisplayInfo({ id: unit.id, config: unit.config }, locale).label
}

/** One select choice. */
export type IArgChoice = { readonly value: string; readonly label: string }

/** Name of the sibling `store` argument of a store field argument (`set.select` → `set.store`). */
function siblingStoreArg(name: string): string {
  /** Last dot of the name. */
  const dot = name.lastIndexOf('.')
  return dot < 0 ? 'store' : `${name.slice(0, dot)}.store`
}

/** Choices of `arg` other than "none", or undefined when it is not a select. */
function ownChoices(
  arg: IStepArgSpec,
  step: IStepRecord,
  ctx: IStepArgContext
): readonly IArgChoice[] | undefined {
  if (arg.kind === 'resource') return operationChoices(ctx.resources, ctx.locale)
  if (arg.kind === 'effect' || arg.kind === 'store') {
    return unitsFor(ctx, arg.kind).map((unit) => ({
      value: unit.id,
      label: unitLabel(unit, ctx.locale)
    }))
  }
  if (arg.kind === 'store-path') {
    /** Store chosen next to the argument. */
    const store = readStepArg(step, siblingStoreArg(arg.name))
    /** Fields of that store. */
    const fields = typeof store === 'string' ? (ctx.storeShapes[store] ?? []) : []
    return fields.map((field) => ({ value: field, label: field }))
  }
  if (arg.kind === 'enum') {
    return (arg.options ?? []).map((option) => ({
      value: option,
      label: optionLabel(arg.name, option, ctx.locale)
    }))
  }
  return undefined
}

/**
 * Selected value and choices of a select argument holding `value`, or undefined when the argument
 * is not edited by a select.
 */
export function argChoices(
  arg: IStepArgSpec,
  step: IStepRecord,
  value: unknown,
  ctx: IStepArgContext
): { readonly value: string; readonly choices: readonly IArgChoice[] } | undefined {
  /** Choices of the argument. */
  const own = ownChoices(arg, step, ctx)
  if (own === undefined) return undefined
  /** Stored value, when the select can show it. */
  const current = typeof value === 'string' && value.length > 0 ? value : undefined
  /** Choices with "none" first. */
  const choices = [{ value: ARG_NONE, label: studioMessages[ctx.locale].stepNone }, ...own]
  if (current !== undefined && !own.some((choice) => choice.value === current)) {
    choices.push({ value: current, label: current })
  }
  return { value: current ?? ARG_NONE, choices }
}

export default defineHelper({})
