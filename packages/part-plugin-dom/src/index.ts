/**
 * Public entry of `@migaia/part-plugin-dom`: configurable browser-native plugin (`domPlugin`) and
 * framework-free browser runtime helpers (`copyToClipboard`, `scrollToTarget`, `setDocumentTitle`,
 * `focusNode`, `openWindow`, `runMotionEffect`).
 */
export {
  domCodegenPlugin as domPlugin,
  domCodegenPlugin,
  type IDomCodegenPluginOptions as IDomPluginOptions,
  type IDomCodegenPluginOptions
} from './codegen.ts'
export {
  ADDRESS_ATTRIBUTE,
  copyToClipboard,
  ERROR_SOURCE,
  focusNode,
  LAYER_Z_INDEX,
  openWindow,
  PartDomErrorCode,
  runMotionEffect,
  scrollToTarget,
  setDocumentTitle,
  type IPartDomErrorCode
} from './runtime-entry.ts'
