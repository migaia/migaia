/** Public entry of `@migaia/part-plugin-query-tanstack`. */
export {
  tanstackQueryCodegenPlugin as tanstackQueryPlugin,
  tanstackQueryCodegenPlugin,
  type ITanstackQueryCodegenPluginOptions as ITanstackQueryPluginOptions,
  type ITanstackQueryCodegenPluginOptions
} from './codegen.ts'
export {
  createTanstackQueryClient,
  createTanstackResourceBindings,
  QueryClient,
  QueryClientProvider,
  QueryEngineProvider,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  useResourceMutation,
  useResourceQueries,
  useResourceQuery,
  type IQueryEngineProviderProps,
  type IQueryKeyInput,
  type IQueryMutationOptions,
  type IQueryReadOptions,
  type IQueryResourceSnapshot,
  type IResourceBindingsHandle,
  type IResourceOperationFn,
  type ITanstackQueryClientOptions,
  type ITanstackResourceBindingsSpec
} from './runtime.tsx'
export * from './error-code.ts'
