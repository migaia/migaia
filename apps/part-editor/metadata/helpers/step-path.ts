/**
 * Step addresses inside an event chain: the value at a path such as `['steps', 0, 'then', 1]`, a
 * copy with a value written there, the key of a step row, the draft owner of a step, and the open
 * control-flow areas: opening or closing one, and how they follow their steps when a list changes.
 */
import { defineHelper } from '@migaia/part-host'
import { followMove } from '@migaia/part-plugin-studio'

/** Path from an event's chain to a step or a step list. */
export type IStepPath = readonly (string | number)[]

/** Value at `path` below `root`, or undefined when the path leaves the value. */
export function valueAt(root: unknown, path: IStepPath): unknown {
  /** Value reached so far. */
  let current = root
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<string | number, unknown>)[key]
  }
  return current
}

/**
 * Copy of `root` with `value` at `path` from position `at`; only the containers on the path are
 * copied, and a missing one is created (a list for a number key).
 */
export function withValueAt(root: unknown, path: IStepPath, value: unknown, at = 0): unknown {
  if (at === path.length) return value
  /** Key written at this level. */
  const key = path[at]!
  /** Copy of the container at this level. */
  const copy = (
    Array.isArray(root)
      ? [...(root as unknown[])]
      : root !== null && typeof root === 'object'
        ? { ...(root as Record<string, unknown>) }
        : typeof key === 'number'
          ? []
          : {}
  ) as Record<string | number, unknown>
  copy[key] = withValueAt(copy[key], path, value, at + 1)
  return copy
}

/** Key of the step row or step list at `path` of the chain of `event`. */
export function stepKey(event: string, path: IStepPath): string {
  return `${event}:${path.join('.')}`
}

/** Draft owner of the step at `path` of the chain of `event` on node `nodeId`. */
export function stepOwner(nodeId: string, event: string, path: IStepPath): string {
  return `${nodeId}:${event}.${path.join('.')}`
}

/** Open area keys with `key` opened, or closed when it is open. */
export function toggledStepMore(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((open) => open !== key) : [...keys, key]
}

/**
 * Open area keys after step `from` of the list at `listPath` moved to `to`, or was removed when
 * `to` is undefined: keys of that step and the steps below it follow it, or go with it; keys of
 * later steps shift; other keys stay.
 */
export function remapStepMore(
  keys: readonly string[],
  event: string,
  listPath: IStepPath,
  from: number,
  to: number | undefined
): string[] {
  /** Key prefix of the steps of the list. */
  const prefix = `${stepKey(event, listPath)}.`
  /** Remapped keys. */
  const out: string[] = []
  for (const key of keys) {
    if (!key.startsWith(prefix)) {
      out.push(key)
      continue
    }
    /** Step index and the path below it. */
    const [head, ...rest] = key.slice(prefix.length).split('.')
    /** Index of the step the key belongs to. */
    const index = Number(head)
    if (to === undefined && index === from) continue
    /** Index after the change. */
    const next = to === undefined ? (index > from ? index - 1 : index) : followMove(index, from, to)
    out.push([`${prefix}${next}`, ...rest].join('.'))
  }
  return out
}

export default defineHelper({})
