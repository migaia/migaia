import { defineStore } from '@migaia/part-host'

/** Initial state for Wave 1 visual demo pages (motion state trigger & numeric shader uniforms). */
export const initialVisualDemo = {
  motionStep: 0,
  shaderSpeed: 1.2,
  shaderMix: 0.5,
  shaderSpeedText: '1.2',
  spotlightClicks: 0
}

export default defineStore({ initial: 'initialVisualDemo', scope: 'page' })
