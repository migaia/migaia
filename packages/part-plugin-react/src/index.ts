/** React codegen target barrel (`@migaia/part-plugin-react`). */
export { bindingExpr, parseResourceBinding } from './emitters/bindings.ts'
export { emitBoot } from './emitters/boot.ts'
export { emitStepValue, handlerProp } from './emitters/events.ts'
export { projectHasI18n } from './emitters/events-values.ts'
export { emitApp, emitPage } from './emitters/page.ts'
export { emitWiring } from './emitters/wiring.ts'
export * from './layer-emitter.ts'
export { createReactTarget, DEFAULT_LAYER_EMITTERS, reactTarget } from './target.ts'
