/** Vite dev/build plugin barrel (`@migaia/part-host/vite`). */
export {
  consumeUploadBody,
  extractNodeSnippet,
  findNode,
  readRequestBody,
  sendJson
} from './http.ts'
export {
  partCodegen,
  type IDevMiddlewareHook,
  type IPartCodegenOptions,
  type IVitePluginLike
} from './plugin.ts'
export { attachDevHtmlMiddleware, type IViteDevServerLike } from './spa.ts'
export {
  buildTailwindViteConfig,
  injectShadcnThemeImport,
  partTailwind,
  projectUsesShadcn,
  SHADCN_THEME_CSS_ID
} from './tailwind.ts'
