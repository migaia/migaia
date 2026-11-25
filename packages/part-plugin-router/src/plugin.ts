/**
 * Router core plugin entry (`plugins/router/plugin.ts`): Dynamically registers `routeLayerEmitter`
 * along with `handlesEventChain` / `emitStep` hooks so `framework/react/emitters/events.ts` needs
 * zero hardcoded router imports.
 */
import type { IPartPlugin } from '@migaia/part-host'
import type { ILayerEmitter } from '@migaia/part-plugin-react'
import {
  emitNavigateStep,
  isNavigateStep,
  isPlainNavigateStep,
  routeLayerEmitter
} from './emitter.ts'

/** Router node-layer emitter extended with event-chain ownership and step emission hooks. */
const routerLayer: ILayerEmitter = {
  ...routeLayerEmitter,
  handlesEventChain: (chain) => chain.steps.length > 0 && chain.steps.every(isPlainNavigateStep),
  emitStep: (ctx, _state, step) => (isNavigateStep(step) ? emitNavigateStep(ctx, step) : undefined)
}

/** Router plugin definition loaded by `scanProject`. */
const routerPlugin: IPartPlugin = {
  name: 'router',
  layerEmitters: [routerLayer]
}

export default routerPlugin
