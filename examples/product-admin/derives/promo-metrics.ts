import { defineDerive } from '@migaia/part-host'

/** Input slice read by `promo-metrics` from the `store-mini` campaign store. */
type IPromoMetricsInputs = {
  readonly 'promo-campaign': {
    readonly headline: string
    readonly shaderSpeed: number
    readonly motionPreset: string
    readonly animRuns: number
  }
}

/** Optional binding parameters passed via `{ derive: 'promo-metrics', params: { ... } }`. */
type IPromoMetricsParams = {
  readonly audience?: string
  readonly multiplier?: number
}

/** Cached campaign uplift projection returned by `promo-metrics`. */
export type IPromoMetricsResult = {
  readonly headline: string
  readonly audience: string
  readonly estimatedUpliftPct: number
  readonly runs: number
  readonly summary: string
}

/** Counts actual non-cached compute executions to verify TTL cache hits. */
let promoComputeRuns = 0

/** Computes a parameterized campaign conversion uplift estimate with TTL caching (State R7). */
export function computePromoMetrics(
  inputs: IPromoMetricsInputs,
  params?: IPromoMetricsParams
): IPromoMetricsResult {
  promoComputeRuns += 1
  const camp = inputs['promo-campaign']
  /** Target audience segment supplied via binding params. */
  const audience =
    typeof params?.audience === 'string' && params.audience.length > 0
      ? params.audience
      : 'VIP Members'
  /** Uplift weight multiplier supplied via binding params. */
  const mult =
    typeof params?.multiplier === 'number' && Number.isFinite(params.multiplier)
      ? params.multiplier
      : 1.2
  /** Preset engagement bonus (pop > fade > slide). */
  const presetBonus = camp.motionPreset === 'pop' ? 4.5 : camp.motionPreset === 'slide' ? 3.2 : 2.4
  /** Projected conversion uplift percentage rounded to 1 decimal place. */
  const estimatedUpliftPct =
    Math.round((8.5 + camp.shaderSpeed * 2.1 + presetBonus) * mult * 10) / 10
  return {
    headline: camp.headline,
    audience,
    estimatedUpliftPct,
    runs: promoComputeRuns,
    summary: `${camp.headline} (${audience}) · +${estimatedUpliftPct}% est. uplift · preset=${camp.motionPreset} · runs=${promoComputeRuns}`
  }
}

/** Parameterized TTL-cached derive computing campaign uplift summary (State R7). */
export default defineDerive({
  reads: [
    'promo-campaign.headline',
    'promo-campaign.shaderSpeed',
    'promo-campaign.motionPreset',
    'promo-campaign.animRuns'
  ],
  compute: 'computePromoMetrics',
  cache: { key: 'promo-metrics', ttl: 5000 }
})
