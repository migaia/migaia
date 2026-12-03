/**
 * Live tick hook (`defineHook`): increments a lightweight counter once per second so live resource
 * statuses read from the preview iframe stay fresh in the Data tab.
 */
import { useEffect, useState } from 'react'
import { defineHook } from '@migaia/part-host'

/** Increments the tick state every `intervalMs`; returns the cleanup that stops the timer. */
function startTicking(
  setTick: (update: (n: number) => number) => void,
  intervalMs: number
): () => void {
  /** Interval handle cleared on cleanup. */
  const id = setInterval(() => setTick(incrementTick), intervalMs)
  return () => clearInterval(id)
}

/** Next tick value. */
function incrementTick(n: number): number {
  return n + 1
}

/** Returns an incrementing tick count every `ms` milliseconds. */
export function useLiveTick(args?: { readonly ms?: number }): { readonly tick: number } {
  /** Monotonic tick state incremented on each timer interval. */
  const [tick, setTick] = useState(0)
  /** Effective polling interval in milliseconds. */
  const intervalMs = args?.ms ?? 1000
  useEffect(() => startTicking(setTick, intervalMs), [intervalMs])
  return { tick }
}

export default defineHook({
  use: 'useLiveTick',
  result: { tick: 'number' }
})
