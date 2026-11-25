/**
 * Public entry of `@migaia/part-plugin-react`: configurable React TSX codegen target plugin
 * (`reactPlugin(options?)`) and minimal generated-code runtime hooks (`useSelect`, `useResource`,
 * `useResources`, `useSubscription`, `useForm`, `useFormError`, `useFormValid`, `FormProvider`,
 * `useActiveForm`, `useT`, `useLocale`, `useObserverEvent`, `useCanvas`, `NodeErrorBoundary`, plus
 * standalone built-in router fallback).
 */
export {
  reactCodegenPlugin as reactPlugin,
  reactCodegenPlugin,
  reactTarget,
  type IReactCodegenPluginOptions as IReactPluginOptions,
  type IReactCodegenPluginOptions
} from './codegen/index.ts'
export {
  BuiltinAppRouter,
  builtinMatchRoutePattern,
  builtinNavigate,
  builtinRegisterDynamicRoute,
  BuiltinRouterLink,
  BuiltinRouterOutlet,
  FormProvider,
  NodeErrorBoundary,
  useActiveForm,
  useBuiltinRouteContext,
  useBuiltinRouteParams,
  useBuiltinRouterLocation,
  useCanvas,
  useForm,
  useFormError,
  useFormValid,
  useLocale,
  useObserverEvent,
  useResource,
  useResources,
  useSelect,
  useSubscription,
  useT,
  type IBuiltinAppRouterProps,
  type IBuiltinRouteGuardContext,
  type IBuiltinRouteMatch,
  type IBuiltinRouteRecord,
  type IBuiltinRouterLocation,
  type IFormProviderProps,
  type INodeErrorBoundaryProps,
  type IUseCanvasOptions,
  type IUseFormResult
} from './runtime/index.tsx'
export { ERROR_SOURCE, PartReactErrorCode, type IPartReactErrorCode } from './error-code.ts'
