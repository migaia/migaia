/**
 * State slice updates and effect step scheduling: the operation shapes of `state.patch@1`, the
 * per-step `schedule` field, store action effect ids and the eject plan of a step's wait. Pure
 * shapes and checks; hosts apply patches and wait.
 */
import { isValueRef, type IStatePathSegments } from './binding.ts'
import { isRecord } from './record.ts'

/** Operation kinds of `state.patch@1`, applied in list order to one draft. Fixed five values. */
export const PatchOp = {
  set: 'set',
  merge: 'merge',
  remove: 'remove',
  insert: 'insert',
  move: 'move'
} as const

/** One patch operation kind. */
export type PatchOp = keyof typeof PatchOp

/**
 * `detail.reason` of STATE_PATCH_INVALID: the target is not an array or not an object, two array
 * items share the `match` key, the ops target two namespaces, `update` names an async derive, an
 * index is used after the array changed structure in the same patch, or the operation's fields do
 * not fit its kind. Fixed seven values.
 */
export const PatchFailureReason = {
  notArray: 'not-array',
  notObject: 'not-object',
  matchAmbiguous: 'match-ambiguous',
  namespaceMixed: 'namespace-mixed',
  updateAsync: 'update-async',
  indexAfterStructural: 'index-after-structural',
  shape: 'shape'
} as const

/** One patch failure reason value. */
export type PatchFailureReason = (typeof PatchFailureReason)[keyof typeof PatchFailureReason]

/**
 * When a chain step starts: `sync` at once (default), `microtask` after the current synchronous
 * code, `task` as a prioritized task, `frame` before the next frame, `idle` when the browser is
 * idle, `yield` after giving the main thread back once. Fixed six values.
 */
export const ScheduleMode = {
  sync: 'sync',
  microtask: 'microtask',
  task: 'task',
  frame: 'frame',
  idle: 'idle',
  yield: 'yield'
} as const

/** One schedule mode. */
export type ScheduleMode = keyof typeof ScheduleMode

/** Priorities of a `task` step, as `scheduler.postTask` names them. Fixed three values. */
export const TaskPriority = {
  userBlocking: 'user-blocking',
  userVisible: 'user-visible',
  background: 'background'
} as const

/** One task priority value. */
export type TaskPriority = (typeof TaskPriority)[keyof typeof TaskPriority]

/**
 * Effect id prefix of external store actions: `store.<namespace>.<action>@1`. Rules use it to tell
 * store action calls from other handlers.
 */
export const STORE_ACTION_EFFECT_PREFIX = 'store.'

/**
 * Reserved argument a functional `set` update's derive receives besides its own `args`: the
 * target's current value in the draft.
 */
export const PATCH_PREVIOUS_ARG = 'previous'

/** Path of a patch target: a dot path, or segments (strings or references) joined with `.`. */
export type IStatePathArg = string | IStatePathSegments

/** Locates one array item by a top-level field compared with `Object.is`. */
export type IPatchMatch = { readonly key: string; readonly value: unknown }

/** Target of `set`, `merge` and `remove`: a container path, an optional item and a sub path. */
export type IPatchTarget = {
  readonly path: IStatePathArg
  readonly match?: IPatchMatch
  readonly index?: number
  readonly at?: string
}

/** Functional update of `set`: a sync derive called with its args and `previous`. */
export type IPatchUpdate = {
  readonly derive: string
  readonly args?: Readonly<Record<string, unknown>>
}

/** Position of an inserted or moved item. */
export type IPatchPosition =
  | { readonly before: IPatchMatch }
  | { readonly after: IPatchMatch }
  | { readonly index: number }

/** One operation of `state.patch@1`. */
export type IPatchOperation =
  | (IPatchTarget & {
      readonly op: 'set'
      readonly value?: unknown
      readonly update?: IPatchUpdate
    })
  | (IPatchTarget & { readonly op: 'merge'; readonly value: Readonly<Record<string, unknown>> })
  | (IPatchTarget & { readonly op: 'remove' })
  | {
      readonly op: 'insert'
      readonly path: IStatePathArg
      readonly value: unknown
      readonly before?: IPatchMatch
      readonly after?: IPatchMatch
      readonly index?: number
    }
  | {
      readonly op: 'move'
      readonly path: IStatePathArg
      readonly from: { readonly match: IPatchMatch } | { readonly index: number }
      readonly to: IPatchPosition
    }

/** Arguments of `state.patch@1`. */
export type IStatePatchArgs = { readonly ops: readonly IPatchOperation[] }

/** Result of `state.patch@1`: whether the stored value changed. */
export type IStatePatchResult = { readonly changed: boolean }

/** Authored `schedule` of a chain step; literals only. */
export type IStepSchedule =
  | ScheduleMode
  | { readonly mode: 'task'; readonly priority?: TaskPriority; readonly delay?: number }
  | { readonly mode: 'idle'; readonly timeout?: number }

/** A schedule a host waits for: every mode but `sync`, with its options. */
export type IResolvedSchedule = {
  readonly mode: Exclude<ScheduleMode, 'sync'>
  readonly priority?: TaskPriority
  readonly delay?: number
  readonly timeout?: number
}

/** Problem of an authored schedule: a value reference anywhere, or bad options. */
export const ScheduleProblem = { literal: 'literal', options: 'options' } as const

/** One schedule problem. */
export type ScheduleProblem = keyof typeof ScheduleProblem

/** True when a value holds a value reference at any depth (bounded by the value's size). */
function holdsRef(value: unknown): boolean {
  if (isValueRef(value)) return true
  if (Array.isArray(value)) return value.some(holdsRef)
  if (isRecord(value)) return Object.values(value).some(holdsRef)
  return false
}

/** True for a non-negative integer. */
function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** Option keys each object mode accepts besides `mode`; fixed two entries. */
const SCHEDULE_OPTIONS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  task: ['priority', 'delay'],
  idle: ['timeout']
})

/** True when an object schedule's option values are valid for its mode. */
function optionValuesOk(schedule: Readonly<Record<string, unknown>>): boolean {
  if (
    schedule.priority !== undefined &&
    !Object.values(TaskPriority).includes(schedule.priority as TaskPriority)
  )
    return false
  if (schedule.delay !== undefined && !isCount(schedule.delay)) return false
  return schedule.timeout === undefined || isCount(schedule.timeout)
}

/**
 * Problem of an authored `schedule`: `literal` when it holds a value reference, `options` when the
 * mode is unknown, an option does not belong to the mode (`priority`/`delay` only with `task`,
 * `timeout` only with `idle`) or a number is not a non-negative integer; undefined when valid or
 * absent.
 */
export function scheduleProblem(schedule: unknown): ScheduleProblem | undefined {
  if (schedule === undefined) return undefined
  if (holdsRef(schedule)) return ScheduleProblem.literal
  if (typeof schedule === 'string')
    return Object.hasOwn(ScheduleMode, schedule) ? undefined : ScheduleProblem.options
  if (!isRecord(schedule)) return ScheduleProblem.options
  /** Options the mode accepts. */
  const allowed = typeof schedule.mode === 'string' ? SCHEDULE_OPTIONS[schedule.mode] : undefined
  if (allowed === undefined) return ScheduleProblem.options
  // Keys of one schedule object; at most a handful, checked against a two-entry list.
  for (const key of Object.keys(schedule))
    if (key !== 'mode' && !allowed.includes(key)) return ScheduleProblem.options
  return optionValuesOk(schedule) ? undefined : ScheduleProblem.options
}

/**
 * Schedule a host waits for, or undefined when the step runs at once: absent, `sync`, or a
 * malformed value (rules report those). Options are copied only when present.
 */
export function resolveStepSchedule(schedule: unknown): IResolvedSchedule | undefined {
  if (schedule === undefined || scheduleProblem(schedule) !== undefined) return undefined
  if (typeof schedule === 'string')
    return schedule === ScheduleMode.sync
      ? undefined
      : { mode: schedule as IResolvedSchedule['mode'] }
  /** Object form. */
  const record = schedule as Readonly<Record<string, unknown>>
  return {
    mode: record.mode as IResolvedSchedule['mode'],
    ...(record.priority === undefined ? {} : { priority: record.priority as TaskPriority }),
    ...(record.delay === undefined ? {} : { delay: record.delay as number }),
    ...(record.timeout === undefined ? {} : { timeout: record.timeout as number })
  }
}

/**
 * Authored form of a schedule built from parts (editors): `{ mode, ...options }` keeps only the
 * options its mode accepts and drops empty ones; no options left gives the mode string; `sync` or
 * no mode gives undefined (the field is removed).
 */
export function normalizeSchedule(
  parts: Readonly<Record<string, unknown>>
): IStepSchedule | undefined {
  /** Mode of the schedule. */
  const mode = parts.mode
  if (typeof mode !== 'string' || mode === ScheduleMode.sync || !Object.hasOwn(ScheduleMode, mode))
    return undefined
  /** Options kept, in the mode's order (at most two keys). */
  const options: Record<string, unknown> = {}
  for (const key of SCHEDULE_OPTIONS[mode] ?? [])
    if (parts[key] !== undefined && parts[key] !== '') options[key] = parts[key]
  return Object.keys(options).length === 0
    ? (mode as ScheduleMode)
    : ({ mode, ...options } as IStepSchedule)
}

/** True when a step with this `schedule` starts later than its trigger (any mode but `sync`). */
export function isDeferredSchedule(schedule: unknown): boolean {
  return resolveStepSchedule(schedule) !== undefined
}

/** Effect id of an external store action (`store.<namespace>.<action>@1`). */
export function storeActionEffectId(namespace: string, action: string): string {
  return `${STORE_ACTION_EFFECT_PREFIX}${namespace}.${action}@1`
}

/** Grammar of store action names (`/^[a-z][a-zA-Z0-9]*$/`). */
export const STORE_ACTION_NAME = /^[a-z][a-zA-Z0-9]*$/

/** True for a `match` shape: a top-level key without a dot and a value field. */
function isMatch(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.key === 'string' &&
    value.key !== '' &&
    !value.key.includes('.') &&
    Object.hasOwn(value, 'value')
  )
}

/** True for an index: a non-negative integer, or a reference evaluated later. */
function isIndex(value: unknown): boolean {
  return isCount(value) || isValueRef(value)
}

/** True for a path argument: a dot path or a non-empty segment list. */
function isPathArg(value: unknown): boolean {
  return (typeof value === 'string' && value !== '') || (Array.isArray(value) && value.length > 0)
}

/** True when a target's `match`/`index`/`at` fields are well formed. */
function targetOk(op: Readonly<Record<string, unknown>>): boolean {
  if (op.match !== undefined && op.index !== undefined) return false
  if (op.match !== undefined && !isMatch(op.match)) return false
  if (op.index !== undefined && !isIndex(op.index)) return false
  return op.at === undefined || (typeof op.at === 'string' && op.at !== '')
}

/** Number of the given keys present on a record (a fixed list of at most three keys). */
function presentCount(record: Readonly<Record<string, unknown>>, keys: readonly string[]): number {
  return keys.filter((key) => record[key] !== undefined).length
}

/** True for a plain object literal value, or a reference evaluated later. */
function isObjectValue(value: unknown): boolean {
  return isValueRef(value) || (isRecord(value) && !Array.isArray(value))
}

/** True when a `move` source and destination are well formed. */
function moveOk(op: Readonly<Record<string, unknown>>): boolean {
  if (!isRecord(op.from) || !isRecord(op.to)) return false
  /** Source and destination. */
  const from = op.from
  const to = op.to
  if (presentCount(from, ['match', 'index']) !== 1) return false
  if (from.match !== undefined ? !isMatch(from.match) : !isIndex(from.index)) return false
  if (presentCount(to, ['before', 'after', 'index']) !== 1) return false
  if (to.index !== undefined) return isIndex(to.index)
  return isMatch(to.before ?? to.after)
}

/** True when `set`'s value/update pair is well formed. */
function setOk(op: Readonly<Record<string, unknown>>): boolean {
  if (Object.hasOwn(op, 'value') === (op.update !== undefined)) return false
  if (op.update === undefined) return true
  return (
    isRecord(op.update) &&
    typeof op.update.derive === 'string' &&
    (op.update.args === undefined || isRecord(op.update.args))
  )
}

/**
 * Shape problem of one authored or evaluated patch operation (rule `state.patch-op-shape`, runtime
 * STATE_PATCH_INVALID `shape`): unknown `op`, missing path, `set` with both or neither of
 * `value`/`update`, `merge` with a non-object value, `insert` with more than one position, a
 * malformed `match`, `index`, `at`, `from` or `to`. True when the operation is malformed.
 */
export function patchShapeBad(op: unknown): boolean {
  if (!isRecord(op) || typeof op.op !== 'string' || !Object.hasOwn(PatchOp, op.op)) return true
  if (!isPathArg(op.path)) return true
  switch (op.op) {
    case PatchOp.set:
      return !targetOk(op) || !setOk(op)
    case PatchOp.merge:
      return !targetOk(op) || !isObjectValue(op.value)
    case PatchOp.remove:
      return !targetOk(op)
    case PatchOp.insert:
      return (
        !Object.hasOwn(op, 'value') ||
        presentCount(op, ['before', 'after', 'index']) > 1 ||
        (op.before !== undefined && !isMatch(op.before)) ||
        (op.after !== undefined && !isMatch(op.after)) ||
        (op.index !== undefined && !isIndex(op.index))
      )
    default:
      return !moveOk(op)
  }
}

/**
 * Literal dot path of a path argument: the string, or the leading string segments joined with `.`
 * when every segment is a string; undefined when a segment is a reference (judged at run time).
 */
export function literalStatePath(path: unknown): string | undefined {
  if (typeof path === 'string') return path
  if (!Array.isArray(path) || path.length === 0) return undefined
  return path.every((segment) => typeof segment === 'string') ? path.join('.') : undefined
}

/** Leading literal namespace of a path argument (its first string segment's first part). */
export function patchNamespace(path: unknown): string | undefined {
  /** Leading text. */
  const head = Array.isArray(path) ? path[0] : path
  if (typeof head !== 'string' || head === '') return undefined
  /** End of the namespace. */
  const dot = head.indexOf('.')
  return dot < 0 ? head : head.slice(0, dot)
}

/** Operations of `state.patch@1` arguments as written (records only); empty for anything else. */
export function patchOperations(args: unknown): readonly Readonly<Record<string, unknown>>[] {
  if (!isRecord(args) || !Array.isArray(args.ops)) return []
  return args.ops.filter((op): op is Readonly<Record<string, unknown>> => isRecord(op))
}

/** True when an operation changes its array's structure (insert, move, or remove of an item). */
export function isStructuralOp(op: Readonly<Record<string, unknown>>): boolean {
  if (op.op === PatchOp.insert || op.op === PatchOp.move) return true
  return (
    op.op === PatchOp.remove &&
    op.at === undefined &&
    (op.match !== undefined || op.index !== undefined)
  )
}

/** True when an operation locates an item of its array by index. */
export function usesIndex(op: Readonly<Record<string, unknown>>): boolean {
  if (op.op === PatchOp.move) {
    /** Source and destination. */
    const from = isRecord(op.from) ? op.from : {}
    const to = isRecord(op.to) ? op.to : {}
    return from.index !== undefined || to.index !== undefined
  }
  return op.index !== undefined
}

/**
 * Index of the first literal operation that locates an item by index after an earlier operation of
 * the same patch changed that array's structure; undefined when none. One pass with a Set of
 * changed literal paths.
 */
export function indexAfterStructural(
  ops: readonly Readonly<Record<string, unknown>>[]
): number | undefined {
  /** Literal array paths changed in structure so far. */
  const changed = new Set<string>()
  for (let index = 0; index < ops.length; index += 1) {
    /** Operation at this position. */
    const op = ops[index] as Readonly<Record<string, unknown>>
    /** Literal path of the operation. */
    const path = literalStatePath(op.path)
    if (path === undefined) continue
    if (usesIndex(op) && changed.has(path)) return index
    if (isStructuralOp(op)) changed.add(path)
  }
  return undefined
}

/** Native browser APIs a step's eject code may need, as `requires` names them. Fixed five. */
export const ScheduleApi = {
  postTask: 'scheduler.postTask',
  yield: 'scheduler.yield',
  animationFrame: 'requestAnimationFrame',
  idleCallback: 'requestIdleCallback',
  microtask: 'queueMicrotask'
} as const

/** One native scheduling API name. */
export type ScheduleApi = (typeof ScheduleApi)[keyof typeof ScheduleApi]

/** Eject plan of one step's wait: code before the step, whether it wraps the step, APIs. */
export type IStepSchedulePlan = {
  readonly code: string
  readonly wrapsStep: boolean
  readonly requires: readonly ScheduleApi[]
}

/**
 * Code templates of the eject plan. The text is the eject contract `partom eject` writes; tests
 * compare it verbatim. `options` is the inner text of an options object literal.
 */
export const ScheduleCode = {
  /** Wraps the step body in a prioritized task. */
  task: (options: string): string => `await scheduler.postTask(() => step(), { ${options} })`,
  /** Gives the main thread back once. */
  yield: 'await scheduler.yield()',
  /** Waits for the next animation frame. */
  frame: 'await new Promise((resolve) => requestAnimationFrame(resolve))',
  /** Waits for an idle period; `options` is empty or `{ timeout: n }`. */
  idle: (options: string): string =>
    `await new Promise((resolve) => requestIdleCallback(resolve${options}))`,
  /** Waits for the end of the current synchronous code. */
  microtask: 'await new Promise((resolve) => queueMicrotask(resolve))'
} as const

/** Inner options text of a task wait: priority, then delay when given, then the chain signal. */
function taskOptions(schedule: IResolvedSchedule): string {
  /** Option entries in a fixed order. */
  const entries = [`priority: '${schedule.priority ?? TaskPriority.userVisible}'`]
  if (schedule.delay !== undefined) entries.push(`delay: ${schedule.delay}`)
  entries.push('signal')
  return entries.join(', ')
}

/**
 * Eject plan of one step's `schedule`: the wait statement placed before the step, whether the step
 * body moves into the wait's callback (`task`), and the native APIs used. `sync`, absent or
 * malformed schedules give empty code. Deterministic: the same input gives the same text.
 */
export function planStepSchedule(schedule: IStepSchedule | undefined): IStepSchedulePlan {
  /** Resolved schedule. */
  const resolved = resolveStepSchedule(schedule)
  if (resolved === undefined) return { code: '', wrapsStep: false, requires: [] }
  switch (resolved.mode) {
    case ScheduleMode.task:
      return {
        code: ScheduleCode.task(taskOptions(resolved)),
        wrapsStep: true,
        requires: [ScheduleApi.postTask]
      }
    case ScheduleMode.yield:
      return { code: ScheduleCode.yield, wrapsStep: false, requires: [ScheduleApi.yield] }
    case ScheduleMode.frame:
      return { code: ScheduleCode.frame, wrapsStep: false, requires: [ScheduleApi.animationFrame] }
    case ScheduleMode.idle:
      return {
        code: ScheduleCode.idle(
          resolved.timeout === undefined ? '' : `, { timeout: ${resolved.timeout} }`
        ),
        wrapsStep: false,
        requires: [ScheduleApi.idleCallback]
      }
    default:
      return { code: ScheduleCode.microtask, wrapsStep: false, requires: [ScheduleApi.microtask] }
  }
}

/**
 * Local fallback installers of the eject output: for each API Safari lacks, the code that installs
 * a stand-in only when the global is missing. `scheduler.postTask` runs on a `MessageChannel`
 * message (a `setTimeout` when `delay` is set), `scheduler.yield` and `requestIdleCallback` on
 * `setTimeout(0)`. APIs every supported browser has are absent.
 */
export const ScheduleFallbackCode: Readonly<Partial<Record<ScheduleApi, string>>> = Object.freeze({
  [ScheduleApi.postTask]: [
    'globalThis.scheduler ??= {}',
    'scheduler.postTask ??= (callback, options = {}) =>',
    '  new Promise((resolve, reject) => {',
    '    const run = () => {',
    '      if (options.signal?.aborted) return reject(options.signal.reason)',
    '      try { resolve(callback()) } catch (error) { reject(error) }',
    '    }',
    '    if (options.delay > 0) return void setTimeout(run, options.delay)',
    '    const channel = new MessageChannel()',
    '    channel.port1.onmessage = run',
    '    channel.port2.postMessage(null)',
    '  })'
  ].join('\n'),
  [ScheduleApi.yield]: [
    'globalThis.scheduler ??= {}',
    'scheduler.yield ??= () => new Promise((resolve) => setTimeout(resolve, 0))'
  ].join('\n'),
  [ScheduleApi.idleCallback]:
    'globalThis.requestIdleCallback ??= (callback) => setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 0 }), 0)'
})

/** File name of the local fallback module the eject output imports once. */
export const SCHEDULE_FALLBACK_MODULE = 'schedule-fallback.ts'

/**
 * Local fallback module for the APIs a project's eject plans require: the installers of the
 * required APIs Safari lacks, in `ScheduleApi` order, or undefined when none is needed. The
 * generator writes it to `SCHEDULE_FALLBACK_MODULE` and imports it once at the entry.
 */
export function planScheduleFallback(
  requires: Iterable<ScheduleApi>
): { readonly module: string; readonly code: string } | undefined {
  /** Required APIs. */
  const wanted = new Set(requires)
  /** Installers of the wanted APIs that need one, in a fixed order (five APIs at most). */
  const parts = Object.values(ScheduleApi)
    .filter((api) => wanted.has(api) && ScheduleFallbackCode[api] !== undefined)
    .map((api) => ScheduleFallbackCode[api] as string)
  return parts.length === 0
    ? undefined
    : { module: SCHEDULE_FALLBACK_MODULE, code: `${parts.join('\n\n')}\n` }
}
