import { defineDerive } from '@migaia/part-host'
import type { IQueueItem } from '../stores/queue-list.ts'

/** Input dependencies projected by `cached-metrics`. */
type ICachedMetricsDeps = {
  readonly 'counter-reducer': { readonly count: number }
  readonly 'queue-list': { readonly items: readonly IQueueItem[] }
}

/** Optional binding parameters passed via `{ derive: 'cached-metrics', params: { ... } }`. */
type ICachedMetricsParams = {
  readonly multiplier?: number
  readonly label?: string
}

/** Structured projection returned by `cached-metrics`. */
export type ICachedMetricsResult = {
  readonly score: number
  readonly runs: number
  readonly summary: string
}

/** Counts actual compute executions to make TTL cache hits observable. */
let computeRuns = 0

/**
 * Computes a weighted queue+counter summary with TTL caching and parameterized multiplier support
 * (State R7).
 */
export function computeCachedMetrics(
  deps: ICachedMetricsDeps,
  params?: ICachedMetricsParams
): ICachedMetricsResult {
  computeRuns += 1
  /** Weight multiplier supplied by binding `params`, defaulting to `1`. */
  const mult = typeof params?.multiplier === 'number' ? params.multiplier : 1
  /** Display prefix label from binding `params`. */
  const label = typeof params?.label === 'string' ? params.label : 'default'
  /** Current reducer counter value. */
  const count = deps['counter-reducer'].count
  /** Current number of queued items. */
  const itemCount = deps['queue-list'].items.length
  /** Weighted combined metric score. */
  const score = (count + itemCount) * mult
  return {
    score,
    runs: computeRuns,
    summary: `[${label}] count=${count} items=${itemCount} score=${score} (runs=${computeRuns})`
  }
}

/** TTL-cached parameterized derive (State R7). */
export default defineDerive({
  reads: ['counter-reducer.count', 'queue-list.items'],
  compute: 'computeCachedMetrics',
  cache: { key: 'metrics', ttl: 5000 }
})
