/**
 * Motion plugin entry (`plugins/motion/plugin.ts`): Dynamically registers `motionLayerEmitter` into
 * the framework plugin registry.
 */
import type { IPartPlugin } from '@migaia/part-host'
import { motionLayerEmitter } from './emitter.ts'

/** Motion plugin definition loaded by `scanProject`. */
export const motionPlugin: IPartPlugin = {
  name: 'motion',
  layerEmitters: [motionLayerEmitter]
}

export default motionPlugin
