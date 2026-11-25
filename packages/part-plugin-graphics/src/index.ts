/**
 * Public entry of `@migaia/part-plugin-graphics`: configurable graphics plugin (`graphicsPlugin`),
 * WebGL2 `ShaderView`, declarative `ScenePreview`, `useCanvas`, and `FrameScheduler`.
 */
export {
  graphicsCodegenPlugin as graphicsPlugin,
  graphicsCodegenPlugin,
  type IGraphicsCodegenPluginOptions as IGraphicsPluginOptions,
  type IGraphicsCodegenPluginOptions
} from './codegen.ts'
export {
  ERROR_SOURCE,
  frames,
  FrameScheduler,
  PartGraphicsErrorCode,
  prefersReducedMotion,
  ScenePreview,
  ShaderView,
  useCanvas,
  type IPartGraphicsErrorCode,
  type ISceneDocument,
  type IScenePreviewProps,
  type ISceneShape,
  type IShaderViewProps,
  type IUseCanvasOptions
} from './runtime-entry.ts'
