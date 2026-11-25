/** Public entry of `@migaia/part-plugin-router-tanstack`. */
export {
  tanstackRouterCodegenPlugin as tanstackRouterPlugin,
  tanstackRouterCodegenPlugin,
  type ITanstackRouterCodegenPluginOptions as ITanstackRouterPluginOptions,
  type ITanstackRouterCodegenPluginOptions
} from './codegen.ts'
export {
  AppRouter,
  matchRoutePattern,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IAppRouterProps,
  type INavigateOptions,
  type IRouteContextValue,
  type IRouteGuard,
  type IRouteGuardContext,
  type IRouteMatchResult,
  type IRouteParams,
  type IRouteRecord,
  type IRouterLinkProps,
  type IRouterLocation,
  type IRouterOutletProps
} from './runtime.tsx'
export * from './error-code.ts'
