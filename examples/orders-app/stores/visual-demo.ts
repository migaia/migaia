import { defineStore } from '@migaia/part-host'

/** Initial state for Wave 1 visual demo pages (motion state trigger & numeric shader uniforms). */
export const initialVisualDemo = {
  motionStep: 0,
  shaderSpeed: 1.2,
  shaderMix: 0.5,
  shaderSpeedText: '1.2',
  spotlightClicks: 0
}

export default defineStore({
  title: { zh: '视觉演示状态', en: 'Visual Demo State' },
  description: {
    zh: '保存动效步骤、着色器速率与聚光灯交互演示参数。',
    en: 'Holds motion step, shader speed/mix uniforms, and spotlight interaction state.'
  },
  initial: 'initialVisualDemo',
  scope: 'page'
})
