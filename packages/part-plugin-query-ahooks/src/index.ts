/** Public entry of `@migaia/part-plugin-query-ahooks`. */
export {
  ahooksQueryCodegenPlugin as ahooksQueryPlugin,
  ahooksQueryCodegenPlugin,
  type IAhooksQueryCodegenPluginOptions as IAhooksQueryPluginOptions,
  type IAhooksQueryCodegenPluginOptions
} from './codegen.ts'
export {
  AhooksQueryClient,
  createAhooksQueryClient,
  createAhooksResourceBindings,
  QueryEngineProvider,
  useRequest,
  useResourceMutation,
  useResourceQueries,
  useResourceQuery,
  type IAhooksResourceBindingsSpec,
  type IQueryEngineProviderProps,
  type IQueryKeyInput,
  type IQueryMutationOptions,
  type IQueryReadOptions,
  type IQueryResourceSnapshot,
  type IResourceBindingsHandle,
  type IResourceOperationFn
} from './runtime.tsx'
export * from './error-code.ts'
