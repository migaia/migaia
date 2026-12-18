/**
 * Browser-safe barrel (`@migaia/part-host` `browser` export condition): exposes unit `defineXXX`
 * factories, localized display/example helpers, and pure O(V+E) graph query functions with zero
 * Node.js runtime imports.
 */
export * from './define.ts'
export * from './editor-target.ts'
export * from './graph-query.ts'
export * from './node-layout.ts'
export * from './step-catalog.ts'
export * from './binding-sources.ts'
export * from './type-shape.ts'
export { STANDARD_DOM_EVENTS } from './graph-types.ts'
export { HostErrorCode } from './error-code.ts'
export { isOverlayPart } from './overlay-part.ts'
