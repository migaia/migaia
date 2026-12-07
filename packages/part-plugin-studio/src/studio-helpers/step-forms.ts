/**
 * Step form helpers over the part-host step catalog: the type of a step, a new step with the
 * catalog defaults, and reads and writes of dotted argument names. The palette and every step form
 * read `STEP_CATALOG`; no other list of step types exists in the studio.
 */
import {
  STEP_ARG_OPTION_LABELS,
  STEP_CATALOG,
  type IStepArgSpec,
  type IStepText,
  type IStepType
} from '@migaia/part-host'

/** A step as stored in metadata: one discriminant key plus its arguments. */
export type IStepRecord = Readonly<Record<string, unknown>>

/**
 * First project unit ids, used to fill required unit arguments of a new step. `resource` is a
 * resource operation (`<resource>.<operation>`), the form a resource step calls.
 */
export type IStepUnitDefaults = {
  readonly effect?: string
  readonly store?: string
  readonly resource?: string
  /** First store with a reducer; a new `dispatch` step sends its action there. */
  readonly reducerStore?: string
  /** First action the reducer store declares, the `type` of a new `dispatch` step. */
  readonly reducerAction?: string
}

/**
 * Type of `step`: the first catalog key the step has, in catalog order. Catalog order matters for a
 * `dialog` step, whose `title` argument is also the name of the `title` step type. The loop is
 * bounded by the catalog size, a compile-time constant (17 entries).
 */
export function stepTypeOf(step: IStepRecord): IStepType | undefined {
  for (const type of Object.keys(STEP_CATALOG) as IStepType[])
    if (Object.hasOwn(step, type)) return type
  return undefined
}

/** Value at a dotted argument name (`set.store`) of `step`, or `undefined`. */
export function readStepArg(step: IStepRecord, name: string): unknown {
  /** Current value along the path. */
  let current: unknown = step
  for (const key of name.split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

/**
 * Copy of `step` with the dotted argument `name` set to `value`; `undefined` deletes the argument
 * and removes a parent object that becomes empty. `step` itself is not changed.
 */
export function writeStepArg(step: IStepRecord, name: string, value: unknown): IStepRecord {
  /** Head key and the rest of the dotted name. */
  const dot = name.indexOf('.')
  if (dot < 0) {
    /** Copy with the leaf updated. */
    const next: Record<string, unknown> = { ...step }
    if (value === undefined) delete next[name]
    else next[name] = value
    return next
  }
  /** Parent key of the nested argument. */
  const head = name.slice(0, dot)
  /** Current parent object, or an empty one. */
  const parent = step[head]
  /** Parent with the nested argument written. */
  const nextParent = writeStepArg(
    parent !== null && typeof parent === 'object' ? (parent as IStepRecord) : {},
    name.slice(dot + 1),
    value
  )
  return writeStepArg(step, head, Object.keys(nextParent).length === 0 ? undefined : nextParent)
}

/** Initial value of one argument of a new step, or `undefined` to leave it out. */
function initialArg(arg: IStepArgSpec, ids: IStepUnitDefaults): unknown {
  if (arg.default !== undefined) return arg.default
  if (arg.required !== true) return undefined
  // Only a store with a reducer takes dispatched actions.
  if (arg.name === 'dispatch.store') return ids.reducerStore ?? ids.store
  if (arg.name === 'dispatch.type') return ids.reducerAction
  if (arg.kind === 'effect') return ids.effect
  if (arg.kind === 'store') return ids.store
  if (arg.kind === 'resource') return ids.resource
  return undefined
}

/**
 * New step of `type` with the catalog defaults and, for required unit arguments without a default,
 * the first unit ids of the project. A type without arguments is written as `{ [type]: true }`.
 */
export function newStep(type: IStepType, ids: IStepUnitDefaults): IStepRecord {
  /** Catalog arguments of the type. */
  const args: readonly IStepArgSpec[] = STEP_CATALOG[type].args
  if (args.length === 0) return { [type]: true }
  /** Step built so far. */
  let step: IStepRecord = {}
  for (const arg of args) step = writeStepArg(step, arg.name, initialArg(arg, ids))
  if (Object.hasOwn(step, type)) return step
  /** True when the type's arguments live under the discriminant (`set.store`). */
  const nested = args.some((arg) => arg.name.startsWith(`${type}.`))
  // Keep the discriminant even when no value is known yet, so the step keeps its type.
  return { [type]: nested ? {} : '', ...step }
}

/**
 * Drag key of a step list: the event plus the path of the list, so a step dragged onto a row of
 * another chain or another nested list is not taken as a move inside this list.
 */
export function stepListKey(event: string, basePath: readonly (string | number)[]): string {
  return `${event}:${basePath.join('.')}`
}

/**
 * Index of the item at `open` after the item at `from` moved to `to` (final index), so state tied
 * to one row follows its step; `undefined` stays `undefined`.
 */
export function followMove(open: number | undefined, from: number, to: number): number | undefined {
  if (open === undefined || open === from) return open === undefined ? undefined : to
  if (from < open && open <= to) return open - 1
  if (to <= open && open < from) return open + 1
  return open
}

/** Localized label of option `option` of enum argument `name`, or the option itself. */
export function optionLabel(name: string, option: string, locale: 'en' | 'zh'): string {
  /** Labels of the argument's options. */
  const labels = (
    STEP_ARG_OPTION_LABELS as Readonly<Record<string, Readonly<Record<string, IStepText>>>>
  )[name]
  return labels?.[option]?.[locale] ?? option
}

/** Test id of the control of argument `name`: `step-arg-<name>` with `.` replaced by `-`. */
export function stepArgTestId(name: string): string {
  return `step-arg-${name.replaceAll('.', '-')}`
}
