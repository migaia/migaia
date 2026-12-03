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
  startProjectViteDevServer,
  ViteDevServerPool,
  type IClosableViteSlot,
  type IProjectViteDevServerOptions,
  type IRunningProjectViteDevServer,
  type IViteDevServerPoolOptions,
  type IViteHmrOptions
} from './dev-server.ts'
export {
  consumeUploadBody,
  extractNodeSnippet,
  findNode,
  readRequestBody,
  sendJson
} from './http.ts'
export {
  partCodegen,
  registerActiveViteServer,
  unregisterActiveViteServer,
  type IDevMiddlewareHook,
  type IPartCodegenController,
  type IPartCodegenOptions,
  type IPartCodegenSlotSnapshot,
  type IVitePluginLike
} from './plugin.ts'
export {
  buildReactDedupeAliases,
  createWorkspaceDepResolverPlugin,
  loadViteCreateServer,
  loadViteModule,
  WORKSPACE_ROOT_DIR,
  type IViteAliasEntry,
  type IViteCreateServerModule,
  type IViteDevServerHandle,
  type IViteRuntimeModule,
  type IWorkspaceDepResolverOptions
} from './resolve.ts'
export { attachDevHtmlMiddleware, type IViteDevServerLike } from './spa.ts'
export {
  buildTailwindViteConfig,
  injectShadcnThemeImport,
  partTailwind,
  projectUsesShadcn,
  SHADCN_THEME_CSS_ID
} from './tailwind.ts'
