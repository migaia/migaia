/**
 * Browser-safe runtime entry of `@migaia/part-plugin-graphics`: WebGL2 `ShaderView`, declarative
 * `ScenePreview`, `useCanvas`, `FrameScheduler`, and error identity with zero `@migaia/part-host`
 * or Node-only imports.
 */
export { ShaderView, type IShaderViewProps } from './shader.tsx'
export {
  ScenePreview,
  type ISceneDocument,
  type IScenePreviewProps,
  type ISceneShape
} from './scene.tsx'
export { frames, FrameScheduler, prefersReducedMotion } from './frame.ts'
export { useCanvas, type IUseCanvasOptions } from '@migaia/part-plugin-react/runtime'
export { ERROR_SOURCE, PartGraphicsErrorCode, type IPartGraphicsErrorCode } from './error-code.ts'
