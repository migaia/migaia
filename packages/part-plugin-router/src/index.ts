/** Public entry of `@migaia/part-plugin-router`: configurable router plugin + React primitives. */
export {
  routerCodegenPlugin as routerPlugin,
  routerCodegenPlugin,
  type IRouterCodegenPluginOptions as IRouterPluginOptions,
  type IRouterCodegenPluginOptions
} from './codegen.ts'
export {
  buildRouteHierarchy,
  computeRelativeChildPath,
  evaluateRouteGuard,
  matchRouteChain,
  matchRoutePattern,
  mergeRouteRecords,
  normalizePathname,
  parseLocationString,
  resolveAllFullRoutePaths,
  resolvePageRoutePath,
  toReactRouterPath,
  toTanstackPath,
  type IAppRouterProps,
  type IGuardOutcome,
  type INavigateOptions,
  type IRouteContextValue,
  type IRouteGuard,
  type IRouteGuardContext,
  type IRouteHierarchy,
  type IRouteMatchResult,
  type IRouteParams,
  type IRouteRecord,
  type IRouterLocation
} from './match.ts'
export {
  AppRouter,
  navigate,
  navigateRoute,
  registerDynamicRoute,
  RouteReactContext,
  RouterBridgeContext,
  RouterBridgeProvider,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IRouterBridge,
  type IRouterBridgeProviderProps,
  type IRouterLinkProps,
  type IRouterOutletProps
} from './runtime.tsx'
export { ERROR_SOURCE, PartRouterErrorCode, type IPartRouterErrorCode } from './error-code.ts'
