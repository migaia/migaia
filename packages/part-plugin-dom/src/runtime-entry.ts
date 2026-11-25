/**
 * Browser-safe runtime entry of `@migaia/part-plugin-dom`: framework-free browser DOM helpers,
 * layer constants, and error identity with zero `@migaia/part-host` or Node-only imports.
 */
export {
  copyToClipboard,
  focusNode,
  openWindow,
  runMotionEffect,
  scrollToTarget,
  setDocumentTitle
} from './runtime.ts'
export { ADDRESS_ATTRIBUTE, LAYER_Z_INDEX } from './layer-constants.ts'
export { ERROR_SOURCE, PartDomErrorCode, type IPartDomErrorCode } from './error-code.ts'
