/**
 * Request layer contract: the `http-api` data definition (an interface table the host turns into
 * resources and write effects), engine option blocks (`query` on resource bindings and `engine` on
 * operations), the engine namespace and engine descriptors, and the constant tables shared by the
 * host, renderers and engine adapters. Shapes and constants only; checks live in
 * `doctor/request-rules.ts`.
 */
import type { IArgValue, IValueRef } from './binding.ts'
import type { IDescriptor, IJsonSchema, IKindSchema } from './types.ts'

/** Descriptor kind of an interface table. */
export const HTTP_API_KIND = 'http-api'

/** HTTP methods an operation may use; seven fixed values. */
export const HttpMethod = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
  HEAD: 'HEAD',
  OPTIONS: 'OPTIONS'
} as const

/** One HTTP method. */
export type HttpMethod = keyof typeof HttpMethod

/** Kinds of operations: a `read` becomes a resource, a `write` a write effect. */
export const HttpOperationKind = { read: 'read', write: 'write' } as const

/** One operation kind. */
export type HttpOperationKind = keyof typeof HttpOperationKind

/** Body encodings of an operation's `body` argument. */
export const HttpBodyEncoding = { json: 'json', form: 'form', text: 'text' } as const

/** One body encoding. */
export type HttpBodyEncoding = keyof typeof HttpBodyEncoding

/**
 * Fields of the request being assembled that `{ $request }` reads inside an interface table's
 * `headers` and `query` (and the args of derives they reference). `headers` is absent on purpose:
 * request headers may not reference each other.
 */
export const RequestRefField = {
  method: 'method',
  url: 'url',
  path: 'path',
  query: 'query',
  body: 'body',
  bodyText: 'bodyText',
  operation: 'operation',
  meta: 'meta'
} as const

/** One `$request` field. */
export type RequestRefField = keyof typeof RequestRefField

/** `$derive` reference used as a callback (paging, select, predicates). */
export type IDeriveRef = {
  readonly $derive: string
  readonly args?: IArgValue
  readonly path?: string
}

/** JSON value carried by `meta` fields. */
export type IJsonValue =
  | string
  | number
  | boolean
  | null
  | readonly IJsonValue[]
  | { readonly [key: string]: IJsonValue }

/** Read modes of a resource binding; one value per mode, fixed size three. */
export const QueryMode = {
  default: 'default',
  suspense: 'suspense',
  infinite: 'infinite'
} as const

/** One read mode. */
export type QueryMode = keyof typeof QueryMode

/**
 * Engine-independent query options (the core fields; same meaning on every engine) plus engine
 * namespaces (`tanstack`, `ahooks`, …) whose fields only the named engine reads.
 */
export type IQueryOptions = {
  readonly staleTime?: number
  readonly gcTime?: number
  readonly retry?: number | boolean | IDeriveRef
  readonly retryDelay?: number | IDeriveRef
  readonly enabled?: boolean | IValueRef
  readonly manual?: boolean
  readonly pollInterval?: number
  readonly pollInBackground?: boolean
  readonly refetchOnMount?: boolean
  readonly refetchOnFocus?: boolean
  readonly refetchOnReconnect?: boolean
  readonly keepPrevious?: boolean
  readonly placeholder?: unknown
  readonly initial?: unknown
  readonly select?: IDeriveRef
  readonly debounce?: number
  readonly throttle?: number
  readonly loadingDelay?: number
  /**
   * Read mode: `default`, `suspense` (the renderer suspends while the snapshot is `loading`) or
   * `infinite` (cursor paging: data is `{ pages, pageParams }`, pages added by
   * `query.fetch-next@1`).
   */
  readonly mode?: QueryMode
  readonly [namespace: string]: unknown
}

/** Names of the core query fields, in the order of the contract table; nineteen entries. */
export const QUERY_CORE_FIELDS = [
  'staleTime',
  'gcTime',
  'retry',
  'retryDelay',
  'enabled',
  'manual',
  'pollInterval',
  'pollInBackground',
  'refetchOnMount',
  'refetchOnFocus',
  'refetchOnReconnect',
  'keepPrevious',
  'placeholder',
  'initial',
  'select',
  'debounce',
  'throttle',
  'loadingDelay',
  'mode'
] as const

/** One core query field. */
export type IQueryCoreField = (typeof QUERY_CORE_FIELDS)[number]

/** Core fields whose value may be a callback written as a `$derive` reference. */
export const QUERY_CALLBACK_FIELDS: readonly IQueryCoreField[] = [
  'retry',
  'retryDelay',
  'placeholder',
  'initial',
  'select'
]

/** Non-negative millisecond count. */
const MS: IJsonSchema = { type: 'number', minimum: 0 }

/**
 * JSON Schema of the core fields' literal values (references are checked separately; a field
 * holding a `$derive` reference is not matched against this schema).
 */
export const QUERY_CORE_SCHEMA: IJsonSchema = {
  type: 'object',
  properties: {
    staleTime: MS,
    gcTime: MS,
    retry: { type: ['number', 'boolean'] },
    retryDelay: MS,
    enabled: { type: 'boolean' },
    manual: { type: 'boolean' },
    pollInterval: MS,
    pollInBackground: { type: 'boolean' },
    refetchOnMount: { type: 'boolean' },
    refetchOnFocus: { type: 'boolean' },
    refetchOnReconnect: { type: 'boolean' },
    keepPrevious: { type: 'boolean' },
    placeholder: {},
    initial: {},
    select: {},
    debounce: MS,
    throttle: MS,
    loadingDelay: MS,
    mode: { enum: Object.values(QueryMode) }
  }
}

/** Paging of an infinite read: the page arg, its first value and the derives giving the next. */
export type IHttpPaging = {
  readonly param: string
  readonly initial: IJsonValue
  readonly next: IDeriveRef
  readonly previous?: IDeriveRef
  readonly maxPages?: number
}

/** One operation of an interface table. */
export type IHttpOperation = {
  readonly kind: HttpOperationKind
  readonly method: HttpMethod
  readonly path: string
  readonly params?: {
    readonly path?: readonly string[]
    readonly query?: readonly string[]
    readonly header?: readonly string[]
    readonly body?: HttpBodyEncoding
  }
  readonly args: IJsonSchema
  readonly result?: IJsonSchema
  readonly headers?: Readonly<Record<string, IArgValue>>
  readonly query?: Readonly<Record<string, IArgValue>>
  readonly engine?: IQueryOptions
  readonly tags?: readonly string[]
  readonly invalidates?: readonly string[]
  readonly meta?: IJsonValue
  readonly paging?: IHttpPaging
}

/** Interface table: a data definition describing one HTTP API's operations. */
export type IHttpApiDescriptor = IDescriptor & {
  readonly kind: typeof HTTP_API_KIND
  readonly baseUrl: string | IValueRef
  readonly headers?: Readonly<Record<string, IArgValue>>
  readonly meta?: IJsonValue
  readonly operations: Readonly<Record<string, IHttpOperation>>
}

/** Kind schema of `http-api`: the base URL and the operations are required. */
export const HTTP_API_KIND_SCHEMA: IKindSchema = Object.freeze({
  required: ['baseUrl', 'operations']
})

/** Extension kind of an engine namespace descriptor; engine adapters register it. */
export const QUERY_NAMESPACE_KIND_NAME = 'query-namespace'

/**
 * An engine namespace: the `namespace` key of query blocks, the `engine` that reads it and the JSON
 * Schema of its fields. Its id is `query.<namespace>@<major>`.
 */
export type IQueryNamespaceDescriptor = IDescriptor & {
  readonly kind: typeof QUERY_NAMESPACE_KIND_NAME
  readonly namespace: string
  readonly engine: string
  readonly schema: IJsonSchema
}

/** Kind schema of `query-namespace`. */
export const QUERY_NAMESPACE_KIND: IKindSchema = Object.freeze({
  required: ['namespace', 'engine', 'schema']
})

/** Extension kind of the active resource engine's descriptor. */
export const RESOURCE_ENGINE_KIND_NAME = 'resource-engine'

/**
 * Id of the descriptor naming the active resource engine. The built-in engine registers it; an
 * engine plugin overrides it, so one id always names the engine in use.
 */
export const RESOURCE_ENGINE_DESCRIPTOR_ID = 'part.resource-engine@1'

/** Descriptor of the active resource engine: its engine name and whether it is the built-in one. */
export type IResourceEngineDescriptor = IDescriptor & {
  readonly kind: typeof RESOURCE_ENGINE_KIND_NAME
  readonly engine: string
  readonly builtin?: boolean
}

/** Kind schema of `resource-engine`. */
export const RESOURCE_ENGINE_KIND: IKindSchema = Object.freeze({ required: ['engine'] })

/** Interceptor stages; requests pass them in this order, responses and errors in reverse. */
export const RequestStage = {
  prepare: 'prepare',
  auth: 'auth',
  sign: 'sign',
  observe: 'observe'
} as const

/** One interceptor stage. */
export type RequestStage = keyof typeof RequestStage

/** React root provider layers, outermost first. */
export const ProviderLayer = {
  client: 'client',
  context: 'context',
  engine: 'engine',
  devtools: 'devtools'
} as const

/** One provider layer. */
export type ProviderLayer = keyof typeof ProviderLayer

/** Lifecycle events resources and write effects emit; blueprints subscribe to them by name. */
export const QueryEvent = {
  querySuccess: 'query:success',
  queryError: 'query:error',
  querySettled: 'query:settled',
  mutationMutate: 'mutation:mutate',
  mutationSuccess: 'mutation:success',
  mutationError: 'mutation:error',
  mutationSettled: 'mutation:settled',
  requestBefore: 'request:before',
  requestFinally: 'request:finally',
  /** A resource's evaluated parameters changed (ahooks `refreshDeps`). */
  requestDepsChange: 'request:deps-change'
} as const

/** One lifecycle event name. */
export type IQueryEvent = (typeof QueryEvent)[keyof typeof QueryEvent]

/**
 * Platform query effects every engine implements with the same ids and args; nineteen ids. Page
 * reads are `fetchNext` / `fetchPrevious`; `hydrate` writes `dehydrate` state into the cache.
 */
export const PlatformQueryEffect = {
  invalidate: 'query.invalidate@1',
  refetch: 'query.refetch@1',
  cancel: 'query.cancel@1',
  reset: 'query.reset@1',
  remove: 'query.remove@1',
  setData: 'query.set-data@1',
  prefetch: 'query.prefetch@1',
  ensure: 'query.ensure@1',
  fetch: 'query.fetch@1',
  fetchNext: 'query.fetch-next@1',
  fetchPrevious: 'query.fetch-previous@1',
  resumePaused: 'query.resume-paused@1',
  clear: 'query.clear@1',
  hydrate: 'query.hydrate@1',
  dehydrate: 'query.dehydrate@1',
  mutationReset: 'mutation.reset@1',
  requestRun: 'request.run@1',
  requestRefresh: 'request.refresh@1',
  requestCancel: 'request.cancel@1'
} as const

/** One platform query effect key. */
export type PlatformQueryEffect = keyof typeof PlatformQueryEffect

/** Platform query resources every engine implements; seven ids. */
export const PlatformQueryResource = {
  fetching: 'query.fetching@1',
  mutating: 'query.mutating@1',
  mutationState: 'query.mutation-state@1',
  data: 'query.data@1',
  state: 'query.state@1',
  restoring: 'query.restoring@1',
  combine: 'query.combine@1'
} as const

/** One platform query resource key. */
export type PlatformQueryResource = keyof typeof PlatformQueryResource
