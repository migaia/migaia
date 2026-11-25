/** Public entry of `@migaia/part-plugin-router-react-router`. */
export {
  reactRouterCodegenPlugin as reactRouterPlugin,
  reactRouterCodegenPlugin,
  type IReactRouterCodegenPluginOptions as IReactRouterPluginOptions,
  type IReactRouterCodegenPluginOptions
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
