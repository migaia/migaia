import { defineStore, type IStoreAction } from '@migaia/part-host'

/** State owned by the Promotion Campaign designer (`emit: 'store-mini'`). */
export type IPromoCampaignState = {
  readonly headline: string
  readonly shaderSpeed: number
  readonly motionPreset: string
  readonly reducedMotion: boolean
  readonly animRuns: number
}

/** Initial campaign banner and motion preview state. */
export const initialPromoCampaign: IPromoCampaignState = {
  headline: 'Autumn Flagship Drop',
  shaderSpeed: 1.5,
  motionPreset: 'pop',
  reducedMotion: false,
  animRuns: 0
}

/** Pure reducer handling speed, preset, reduced-motion, and headline actions on `promo-campaign`. */
export function promoReducer(
  state: IPromoCampaignState,
  action: IStoreAction
): IPromoCampaignState {
  /** Typed optional action payload record. */
  const payload = action.payload as Readonly<Record<string, unknown>> | undefined
  if (action.type === 'setSpeed') {
    const raw = Number(payload?.speed ?? state.shaderSpeed)
    const speed = Number.isFinite(raw) ? Math.max(0.2, Math.min(5, raw)) : state.shaderSpeed
    return { ...state, shaderSpeed: speed, animRuns: state.animRuns + 1 }
  }
  if (action.type === 'setPreset') {
    const preset =
      typeof payload?.preset === 'string' && payload.preset.length > 0
        ? payload.preset
        : state.motionPreset
    return { ...state, motionPreset: preset, animRuns: state.animRuns + 1 }
  }
  if (action.type === 'toggleReduced') {
    return { ...state, reducedMotion: !state.reducedMotion, animRuns: state.animRuns + 1 }
  }
  if (action.type === 'setHeadline') {
    const headline = typeof payload?.headline === 'string' ? payload.headline : state.headline
    return { ...state, headline }
  }
  return state
}

/** Pluggable `store-mini` reducer-backed store driving the Promotion Campaigns live preview. */
export default defineStore({
  initial: 'initialPromoCampaign',
  reducer: 'promoReducer',
  actions: {
    setSpeed: ['speed'],
    setPreset: ['preset'],
    toggleReduced: [],
    setHeadline: ['headline']
  },
  scope: 'app'
})
