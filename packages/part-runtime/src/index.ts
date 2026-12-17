/**
 * Core runtime barrel (`framework/core/`): owner of Store, structural patch, ResourceRead,
 * replaceable `http` Feature, error codes/report hook, and dev inspection recording.
 */
export {
  AppError,
  createErrorRaiser,
  createMergedErrorRaiser,
  isAppError,
  type IAppErrorInit,
  type IAppErrorRaiseOptions,
  type IErrorCatalogEntry,
  type IErrorRaiser
} from './app-error.ts'
export {
  AsyncDeriveController,
  DEFAULT_DERIVE_CACHE_MAX_ENTRIES,
  DeriveCache,
  SharedDeriveResult,
  buildDeriveCacheKey,
  evalCachedDerive,
  type IAsyncDeriveContext,
  type IAsyncDeriveOptions,
  type IAsyncDeriveSnapshot
} from './derive.ts'
export {
  ERROR_EVENT_RATE,
  ErrorOrigin,
  ErrorOutlet,
  type IAppErrorEvent,
  type IAppErrorSubscriber,
  type IErrorOutletConfig,
  type IErrorReportContext,
  type IErrorSummary,
  type IOnErrorCallback
} from './errors.ts'
export { devRecord } from './dev.ts'
export {
  CORE_ERROR_SOURCE,
  CoreErrorCode,
  ERROR_SOURCE,
  createCoreError,
  onRuntimeError,
  reportError,
  type ICodedError,
  type IRuntimeErrorListener
} from './error-code.ts'
export { ModelFieldType } from './types.ts'
export type {
  IAppErrorSeverity,
  IErrorCodeSpec,
  IModelConfig,
  IModelFieldSpec,
  IModelFieldType,
  IStoreHandle
} from './types.ts'
export {
  FormRuntime,
  buildErrorSummary,
  buildFieldAria,
  buildSubmitControlState,
  collectLocalFormErrors,
  focusFirstInvalidElement,
  isStandardSchema,
  validateModelField,
  validateStandardSchema,
  type IFieldAriaProps,
  type IFieldFormatter,
  type IFieldParser,
  type IFieldValidator,
  type IFormErrorSummary,
  type IFormFieldSnapshot,
  type IFieldRuleText,
  type IFormRuntimeOptions,
  type IFormSnapshot,
  type IFormValidator,
  type IStandardSchemaIssue,
  type IStandardSchemaResult,
  type IStandardSchemaV1,
  type IStandardValidationOutcome,
  type ISubmitControlState
} from './form.ts'
export {
  FORM_STATE_KEYS,
  fieldControlId,
  formStatusText,
  type IFormFieldHandle,
  type IFormStateHandle,
  type IFormSetFieldOptions,
  type IFormSubmitOutcome,
  type IFormValidateOutcome
} from './form-handle.ts'
export {
  formatDateTime,
  formatMessage,
  formatNumber,
  formatRelativeTime,
  resolveCatalogMessage,
  resolveErrorMessage,
  type IMessageCatalog,
  type IMessageParams
} from './i18n.ts'
export {
  IncrementalDeriveRunner,
  diffInputKeys,
  registerChunkTransitionRunner,
  runChunkedWork,
  yieldChunkSlot,
  type IChunkScheduleMode,
  type IChunkedWorkResult,
  type IIncrementalCompute
} from './incremental.ts'
export {
  PaginationController,
  type IPageInfo,
  type IPageSnapshot,
  type IPaginateConfig,
  type IPaginationOptions,
  type IPaginationResetWatcher
} from './pagination.ts'
export { isTransactionalStore, runTransaction, type ITransactionalStore } from './transaction.ts'
export {
  addHttpInterceptor,
  applyRequestInterceptors,
  clearHttpInterceptors,
  defineHttpApi,
  executeInterceptedHttp,
  type IHttpApiCallOptions,
  type IHttpApiClient,
  type IHttpApiOptions,
  type IHttpEndpointSpec,
  type IHttpInterceptor,
  type IHttpInterceptorRequest,
  type IHttpInterceptorStage
} from './http-api.ts'
export {
  fetchHttp,
  getHttpFeature,
  httpRequest,
  notifyHttpProgress,
  setHttpFeature,
  type IHttpFeature,
  type IHttpProgress,
  type IHttpProgressEvent,
  type IHttpRequestOptions,
  type IHttpResponse
} from './http.ts'
export {
  ResourceRead,
  callReadOp,
  callWriteOp,
  createOpContext,
  invalidateResourceTags,
  registerResourceTags,
  registerTagInvalidator,
  runResourceWrite,
  unregisterResourceTags,
  type IResourceOpContext,
  type IResourceReadOptions,
  type IResourceSource,
  type ISnapshot,
  type ISnapshotProgress,
  type IStreamConnection,
  type ITagInvalidator
} from './resource.ts'
export {
  ResourceStream,
  type IResourceStreamOptions,
  type IStreamEvent,
  type IStreamFold,
  type IStreamOpContext,
  type IStreamRequest,
  type IStreamRetry
} from './resource-stream.ts'
export {
  SseParser,
  fetchSse,
  getSseFeature,
  setSseFeature,
  type IRawSseEvent,
  type ISseChunk,
  type ISseFeature,
  type ISseOutcome,
  type ISseSink
} from './sse.ts'
export { SSE_CONTENT_TYPE, SseHeader } from './sse-text.ts'
export {
  browserWebSocket,
  getWsFeature,
  setWsFeature,
  toWebSocketUrl,
  type IWsChannel,
  type IWsFeature,
  type IWsRequest
} from './ws.ts'
export { WsCloseCode } from './ws-text.ts'
export {
  AgentActionKind,
  AgentRegistry,
  PageAgent,
  agentRegistry,
  type IAgentActRequest,
  type IAgentAuditRecord,
  type IAgentEvent,
  type IAgentRequest,
  type IAgentSnapshot,
  type IAgentSnapshotAction,
  type IAgentSnapshotNode,
  type IAgentTarget,
  type IPageAgentOptions
} from './agent.ts'
export {
  Store,
  applyStatePatch,
  createExternalStoreHandle,
  patchExternalStore,
  setExternalField,
  type IExternalStore,
  type IPersist,
  type IStatePatchOp,
  type IStoreAction,
  type IStoreOptions,
  type IStoreReducer
} from './store.ts'
export { coreErrorText } from './text.ts'
