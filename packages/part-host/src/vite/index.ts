/** Vite dev/build plugin barrel (`@migaia/part-host/vite`). */
export {
  AGENT_MAP_HMR_EVENT,
  AgentMapController,
  DEV_SERVER_DISCOVERY_REL,
  removeDevServerDiscovery,
  writeDevServerDiscovery,
  type IAgentMapActivityEvent,
  type IAgentMapActivityKind,
  type IAgentMapFocus,
  type IAgentMapFocusEvent,
  type IAgentMapHmrPayload
} from './agent-map.ts'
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
