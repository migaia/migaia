/**
 * Browser-native scheduling helper (`framework/browser/schedule.ts`, State R5): Supports `sync`,
 * `microtask`, `task` (`scheduler.postTask`), `frame` (`requestAnimationFrame`), `idle`
 * (`requestIdleCallback`), `yield` (`scheduler.yield` / `MessageChannel`), `transition` (React
 * `startTransition` when registered, else microtask), and `{ mode, priority, delay, timeout }`.
 */

/** Standard Prioritized Task Scheduling priority tiers (State R5). */
export type ISchedulePriority = 'user-blocking' | 'user-visible' | 'background'

/** Schedule mode names supported by `waitSchedule`. */
export type IScheduleMode =
  | 'sync'
  | 'microtask'
  | 'task'
  | 'frame'
  | 'idle'
  | 'yield'
  | 'transition'

/** Schedule specification matching State R5 (`state-scheduling`). */
export type IScheduleSpec =
  | IScheduleMode
  | {
      readonly mode: IScheduleMode
      readonly priority?: ISchedulePriority
      readonly delay?: number
      readonly timeout?: number
    }

/** Optional browser `scheduler` global shape (`postTask` and `yield`). */
type IBrowserScheduler = {
  readonly yield?: (opts?: {
    readonly priority?: ISchedulePriority
    readonly signal?: AbortSignal
  }) => Promise<void>
  readonly postTask?: (
    cb: () => void,
    opts: {
      readonly priority?: ISchedulePriority
      readonly delay?: number
      readonly signal?: AbortSignal
    }
  ) => Promise<void>
}

/** Optional transition scheduler registered by the UI target (e.g. React `startTransition`). */
let transitionRunner: ((fn: () => void) => void) | undefined

/** Registers the host UI framework's transition runner (e.g. `React.startTransition`). */
export function registerTransitionRunner(runner: (fn: () => void) => void): void {
  transitionRunner = runner
}

/** Schedules a callback on the next animation frame (falls back to `setTimeout` outside browsers). */
function scheduleFrame(resolve: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
  else setTimeout(resolve, 0)
}

/** Schedules a callback on the next browser idle window (falls back to `setTimeout`). */
function waitIdleSlot(timeout: number | undefined): Promise<void> {
  /** Optional `requestIdleCallback` function on globalThis. */
  const ric = (
    globalThis as {
      readonly requestIdleCallback?: (cb: () => void, opts?: { readonly timeout?: number }) => void
    }
  ).requestIdleCallback
  if (typeof ric !== 'function') return new Promise<void>((resolve) => setTimeout(resolve, 0))
  return new Promise<void>((resolve) => {
    ric(resolve, timeout === undefined ? undefined : { timeout })
  })
}

/**
 * Resolves `resolve` from a one-shot `MessageChannel` message (a macrotask without the timer
 * clamp).
 */
function postYieldMessage(resolve: () => void): void {
  /** Single-shot message channel used for immediate macrotask yielding. */
  const channel = new MessageChannel()
  channel.port1.addEventListener('message', () => closeYieldChannel(channel, resolve), {
    once: true
  })
  channel.port1.start()
  channel.port2.postMessage(null)
}

/** Closes both ports of a used yield channel and resolves the waiting yield. */
function closeYieldChannel(channel: MessageChannel, resolve: () => void): void {
  channel.port1.close()
  channel.port2.close()
  resolve()
}

/**
 * Yields control to the browser event loop via `MessageChannel` (zero timer clamp) or
 * `setTimeout(0)`.
 */
function waitMacrotaskYield(): Promise<void> {
  if (typeof MessageChannel === 'function') {
    return new Promise<void>((resolve) => postYieldMessage(resolve))
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

/**
 * Yields inside the registered `startTransition` runner if present, otherwise defers to a
 * microtask.
 */
function waitTransitionSlot(): Promise<void> {
  if (transitionRunner !== undefined) {
    /** Captured active transition runner reference. */
    const run = transitionRunner
    return new Promise<void>((resolve) => {
      run(resolve)
    })
  }
  return new Promise<void>((resolve) => queueMicrotask(resolve))
}

/** No-op task body passed to `scheduler.postTask`. */
function noopTask(): void {}

/** Runs `work` inside the registered transition runner when `spec` requests `'transition'`. */
export function runTransitionWork<T>(work: () => T): T | undefined {
  if (transitionRunner === undefined) return work()
  /** Return value captured when `transitionRunner` executes synchronously. */
  let result: T | undefined
  transitionRunner(() => {
    result = work()
  })
  return result
}

/** Waits for the browser-native scheduling slot requested by an event chain step (State R5). */
export async function waitSchedule(spec: IScheduleSpec, signal?: AbortSignal): Promise<void> {
  if (spec === 'sync') return
  /** Normalized scheduling mode string. */
  const mode: IScheduleMode = typeof spec === 'string' ? spec : spec.mode
  if (mode === 'sync') return
  if (mode === 'microtask') {
    await new Promise<void>((resolve) => queueMicrotask(resolve))
    return
  }
  if (mode === 'transition') {
    await waitTransitionSlot()
    return
  }
  if (mode === 'frame') {
    await new Promise<void>(scheduleFrame)
    return
  }
  if (mode === 'idle') {
    /** Optional idle deadline timeout in ms. */
    const timeout = typeof spec === 'object' ? spec.timeout : undefined
    await waitIdleSlot(timeout)
    return
  }
  /** Optional browser `scheduler` API. */
  const sched = (globalThis as { readonly scheduler?: IBrowserScheduler }).scheduler
  /** Task priority for `scheduler.postTask` or `scheduler.yield`. */
  const priority: ISchedulePriority =
    typeof spec === 'object' ? (spec.priority ?? 'user-visible') : 'user-visible'
  if (mode === 'yield') {
    if (typeof sched?.yield === 'function') {
      try {
        await sched.yield(
          typeof spec === 'object' && (spec.priority !== undefined || signal !== undefined)
            ? { priority, signal }
            : undefined
        )
        return
      } catch {
        await sched.yield()
        return
      }
    }
    await waitMacrotaskYield()
    return
  }
  /** Optional task delay in ms. */
  const delay = typeof spec === 'object' ? (spec.delay ?? 0) : 0
  if (typeof sched?.postTask === 'function') {
    await sched.postTask(noopTask, { priority, delay, signal })
    return
  }
  await new Promise<void>((resolve) => setTimeout(resolve, delay))
}
