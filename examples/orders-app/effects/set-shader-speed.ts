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
  title: { zh: '调整着色器速度', en: 'Set Shader Speed' },
  description: {
    zh: '将滑块输入限制在有效范围并同步更新着色器速率状态。',
    en: 'Clamps slider input and updates the numeric shader speed in the visual demo store.'
  },
  run: 'setShaderSpeed',
  reads: [],
  writes: ['visual-demo'],
  resources: []
})
