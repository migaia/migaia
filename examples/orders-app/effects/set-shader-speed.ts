import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Updates numeric `shaderSpeed` and its text representation from slider input change events. */
export function setShaderSpeed(ctx: IEffectContext): void {
  const raw = String(ctx.detail ?? '1.2')
  const parsed = Number.parseFloat(raw)
  const clamped = Number.isFinite(parsed) ? Math.max(0.1, Math.min(5, parsed)) : 1.2
  ctx.stores['visual-demo'].set({
    ...ctx.stores['visual-demo'].get(),
    shaderSpeedText: String(clamped),
    shaderSpeed: clamped
  })
}

export default defineEffect({
  run: 'setShaderSpeed',
  reads: [],
  writes: ['visual-demo'],
  resources: []
})
