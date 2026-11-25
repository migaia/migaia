/** Public entry of the part contract: blueprint and address grammar, descriptors, schemas and rules. */
export {
  createAddressIndex,
  formatAddress,
  isValidName,
  parseAddress,
  resolveAddress,
  tagSegmentName,
  type IAddressIndex,
  type IIndexedNode,
  type IParsedAddress
} from './address.ts'
export { isPartNode, parseBlueprint } from './blueprint.ts'
export {
  FieldRead,
  isResourceBinding,
  ModelFieldFormat,
  ResourceStatus,
  type IFieldBehavior,
  type IModelBody,
  type IModelFieldDisplay,
  type IModelRelation,
  type IResourceBehavior,
  type IResourceBinding,
  type IResourceSnapshot
} from './data.ts'
export { defineModel, type IModelDefinition, type IModelSpec } from './model.ts'
export { checkModels, MODEL_RELATION_TARGET } from './models-check.ts'
export {
  HTTP_API_KIND,
  HTTP_API_KIND_SCHEMA,
  HttpBodyEncoding,
  HttpMethod,
  HttpOperationKind,
  PlatformQueryEffect,
  PlatformQueryResource,
  ProviderLayer,
  QUERY_CALLBACK_FIELDS,
  QUERY_CORE_FIELDS,
  QUERY_CORE_SCHEMA,
  QUERY_NAMESPACE_KIND,
  QUERY_NAMESPACE_KIND_NAME,
  QueryEvent,
  QueryMode,
  RequestRefField,
  RequestStage,
  RESOURCE_ENGINE_DESCRIPTOR_ID,
  RESOURCE_ENGINE_KIND,
  RESOURCE_ENGINE_KIND_NAME,
  type IDeriveRef,
  type IHttpApiDescriptor,
  type IHttpOperation,
  type IHttpPaging,
  type IJsonValue,
  type IQueryCoreField,
  type IQueryEvent,
  type IQueryNamespaceDescriptor,
  type IQueryOptions,
  type IResourceEngineDescriptor
} from './request-layer.ts'
export {
  checkHttpApiDescriptor,
  checkHttpApis,
  checkQueryBlock,
  checkRefPlaces,
  RequestRule,
  type IRequestProblem,
  type IRequestRule
} from './doctor/request-rules.ts'
export { isDescriptorId, splitDescriptorId } from './descriptor-id.ts'
export {
  PART_STATE_ASSIGN,
  PART_STATE_PATCH,
  planPartState,
  type IPartStateDeclaration,
  type IPartStatePlan
} from './part-state.ts'
export {
  HOOK_ELEMENT_FORMAT,
  HOOK_ELEMENT_SCHEMA,
  HOOK_ELEMENTS_SCHEMA,
  HOOK_HANDLE_FORMAT,
  ReactHook,
  HOOK_TARGET_LIST_MESSAGE,
  HookElementGlobal,
  acceptsElementList,
  hookElementSchemas,
  isHookElementGlobal,
  HOOK_UNKNOWN_RULE,
  HOOK_CLEANUP_EVENT,
  HOOK_EVENT_PREFIX,
  HOOK_NAME_PATTERN,
  hookArgNames,
  hookElementFields,
  hookEventName,
  HookType,
  hookUses,
  isHookName,
  parseHookEvent,
  planDeriveMemo,
  planHookCalls,
  planTransitions,
  SUBSCRIPTION_QUEUE_LIMIT,
  SubscriptionConcurrency,
  type IDeriveMemoPlan,
  type IHookCallPlan,
  type IHookUse,
  type IReactCallPlan,
  type ITransitionPlan
} from './hooks.ts'
export { validateDescriptor } from './descriptor.ts'
export {
  catchEntries,
  catchSteps,
  eventEntries,
  eventNameOf,
  isModifierRef,
  modifierArgs,
  modifierId,
  normalizeEventEntry,
  type IEventEntry
} from './event-key.ts'
export {
  expandFragments,
  FRAGMENT_MAX_DEPTH,
  FRAGMENT_MAX_NODES,
  type IFragmentExpansion,
  type IFragmentUsage
} from './fragments.ts'
export { ERROR_SOURCE, PartContractErrorCode, type IPartContractErrorCode } from './error-code.ts'
export type { IPartContractError } from './errors.ts'
export {
  createRuleEngine,
  defineRule,
  type IIssueInput,
  type IRuleContext,
  type IRuleDefinition,
  type IRuleEngine,
  type IRuleEngineOptions,
  type IRulePhase,
  type IRuleSpec
} from './rules.ts'
export {
  assertNoTransform,
  toCatalogSchema,
  validateArgs,
  type IStandardSchemaInput
} from './schema.ts'
export { LAYOUT_COLLAPSE_EVENT, LandmarkElement, LayoutProp, type ILayoutProps } from './layout.ts'
export { applyPatch } from './platform/patch.ts'
export { descriptorView } from './platform/view.ts'
export {
  collectDefinitions,
  CONTENT_HASH_PATTERN,
  DataDefinitionKind,
  hashBytes,
  isContentHash,
  isModuleName,
  parseSnapshot,
  RemoteExportKind,
  SnapshotInvalidReason,
  type IDataDefinitionRef,
  type IPartLock,
  type IPartSnapshot,
  type IRemoteModuleRef
} from './platform/lock.ts'
export { ReferenceKind, type IDefinitionReference } from './platform/references.ts'
export { groupRemoteDefinitions, type IRemoteDefinitionGroups } from './platform/remote-groups.ts'
export {
  DataDefinitionInvalidReason,
  findExternalRefs,
  remoteDataDefinitionsOf,
  toRuntimeDataDefinition,
  type IRemoteDataDefinition,
  type IRuntimeDataDefinition
} from './platform/data-definitions.ts'
export {
  ASSET_REF_PATTERN,
  formatAssetRef,
  parseAssetRef,
  rewriteAssetRefs,
  rewriteAssetRefsInOps
} from './platform/assets.ts'
export {
  diffBlueprint,
  diffDraftContent,
  type IDraftContent,
  type IDraftDiff
} from './platform/diff.ts'
export {
  COMMAND_META_KEY,
  commandDescriptorId,
  commandDescriptors,
  type ICommandDescriptorMeta,
  type ICommandDescriptorOptions,
  type ICommandEntryShape
} from './platform/command-descriptors.ts'
export { isPlatformId, isScopedMaterialId, PLATFORM_ID_PATTERN } from './platform-id.ts'
export { JsonStandardSchema, JSON_STANDARD_SCHEMA_VENDOR } from './json-standard-schema.ts'
export {
  BuiltinKind,
  CATEGORY_DROP_TARGETS,
  DropTarget,
  EditorControl,
  FacetName,
  MaterialCategory,
  materialCategoryOf,
  NodeLayer
} from './editor-hints.ts'
export {
  argRefs,
  conditionLeaves,
  ConditionLimit,
  conditionRefs,
  isCondition,
  isConditionOperator,
  isValueRef,
  MERGE_MAX_ITEMS,
  ValueRefKey,
  valueRefKey,
  valueRefPath,
  type IArgValue,
  type ICondition,
  type IJsonLiteral,
  type ILocatedRef,
  type IStatePathSegments,
  type IValueRef
} from './binding.ts'
export {
  checkPlatformEffectArgs,
  CONFIRM_RESULT_JSON_SCHEMA,
  isSafeInternalPath,
  NAVIGATE_EFFECT,
  PLATFORM_EFFECT_ARGS,
  PlatformDerive,
  PlatformEffect,
  SAFE_INTERNAL_PATH
} from './platform-effects.ts'
export {
  indexAfterStructural,
  isDeferredSchedule,
  isStructuralOp,
  literalStatePath,
  normalizeSchedule,
  PATCH_PREVIOUS_ARG,
  PatchFailureReason,
  patchNamespace,
  PatchOp,
  patchOperations,
  patchShapeBad,
  planScheduleFallback,
  planStepSchedule,
  resolveStepSchedule,
  SCHEDULE_FALLBACK_MODULE,
  ScheduleApi,
  ScheduleCode,
  ScheduleFallbackCode,
  ScheduleMode,
  ScheduleProblem,
  scheduleProblem,
  STORE_ACTION_EFFECT_PREFIX,
  STORE_ACTION_NAME,
  storeActionEffectId,
  TaskPriority,
  usesIndex,
  type IPatchMatch,
  type IPatchOperation,
  type IPatchPosition,
  type IPatchTarget,
  type IPatchUpdate,
  type IResolvedSchedule,
  type IStatePatchArgs,
  type IStatePatchResult,
  type IStatePathArg,
  type IStepSchedule,
  type IStepSchedulePlan
} from './state-schedule.ts'
export {
  StateScheduleRule,
  scheduledSteps,
  type IScheduledStep,
  type IStateScheduleRule
} from './doctor/state-schedule-rules.ts'
export {
  BLANK_TARGET,
  BOUNDARY_FALLBACK_SLOT,
  boundaryOfFallback,
  inBoundaryFallback,
  BOUNDARY_RESERVED_PROPS,
  BUILTIN_ROUTER_ENGINE,
  BOUNDARY_RESET_EFFECT,
  BOUNDARY_RESET_LIMIT,
  BOUNDARY_RESET_WINDOW_MS,
  ERROR_CHAIN_LIMIT,
  ERROR_EVENT_RATE,
  ERROR_EVENT_WINDOW_MS,
  ErrorOrigin,
  isExternalHref,
  NavigateMode,
  PART_ERROR_EVENT,
  PART_ERROR_EVENT_DETAIL,
  PART_ERROR_EVENT_SOURCE,
  PROP_REFS_KEYWORD,
  propRefsChild,
  propRefsPlan,
  ROUTER_ENGINE_PLUGIN,
  SELF_TARGET,
  serializeWindowFeatures,
  SUBMIT_EFFECT,
  summarizeCauses,
  summarizeError,
  WINDOW_FEATURE_KEYS,
  WINDOW_FEATURES_SCHEMA,
  WindowEffect,
  type IBoundaryLayer,
  type IErrorCause,
  type IErrorSummary,
  type IPartErrorEvent,
  type IPropRefsPlan,
  type IWindowFeatureKey,
  type IWindowFeatures
} from './app-shell.ts'
export { formDirty, issuesByField } from './form.ts'
export { PART_PROPS_LIMIT } from './part-granularity.ts'
export {
  checkDelivery,
  type ICapabilityManifest,
  type IDeliveryResult
} from './platform/manifest.ts'
export {
  DEFAULT_STATE_SOURCES,
  isStoreSource,
  isWritableSource,
  REFERENCE_SOURCES,
  referenceSource,
  STATE_SOURCE_ORDER,
  StateSource,
  stateSourceOf,
  type IStoreSource
} from './state-source.ts'
export {
  collectStores,
  DEFAULT_STATE_NAMESPACES,
  isDefaultStateNamespace,
  stateNamespaceOf
} from './platform/stores.ts'
export {
  artifactKey,
  ChangesetStatus,
  checkBase,
  type IChangeset,
  type IChangesetArtifact,
  type IChangesetResult
} from './platform/changeset.ts'
export { mergeBlueprint, type IMergeConflict, type IMergeResult } from './platform/merge.ts'
export {
  AuditAction,
  AuditCredential,
  AuditOutcome,
  auditTargets,
  type IAuditRecord,
  type IAuditTarget,
  type IAuthorKind,
  type IProvenance
} from './platform/audit.ts'
export { TraceEventKind, TraceStage, type ITraceEvent, type ITraceStep } from './platform/trace.ts'
export { checkJsonValue, type IJsonMismatch } from './json-check.ts'
export {
  checkMotionFacet,
  isKeyframeKey,
  MotionTrigger,
  type IMotionFacet,
  type IMotionKeyframe,
  type IMotionProblem,
  type IMotionSpec,
  type IMotionStateSpec
} from './motion.ts'
export {
  EVENT_SOURCE_KIND,
  EVENT_SOURCE_KIND_NAME,
  MOTION_PRESET_KIND,
  MOTION_PRESET_KIND_NAME,
  type IEventSourceDescriptor,
  type IMotionPresetDescriptor
} from './extension-kinds.ts'
export {
  SCENE_JSON_SCHEMA,
  SceneIssueText,
  validateScene,
  type ISceneCamera,
  type ISceneDocument,
  type ISceneIssue,
  type ISceneLight,
  type ISceneNode,
  type IVector3
} from './scene.ts'
export {
  checkMessages,
  descriptorText,
  isMessageKey,
  isMessageName,
  isMessageNamespace,
  MESSAGE_META_KEY,
  MessageLimit,
  MessageRule,
  parseMessage,
  splitMessageName,
  type ICompiledMessage,
  type IDescriptorTextField,
  type IMessageCatalog,
  type IMessageCheckInput,
  type IMessageMeta,
  type IMessageNamespaceCheck,
  type IMessageParse,
  type IMessagePart,
  type IMessagePattern,
  type IMessageRule,
  type IMessageValue,
  type IPluralMessage,
  type ISelectMessage
} from './i18n.ts'
export { LayerLevel } from './types.ts'
export type {
  ILandmark,
  ILayoutBehavior,
  ILayoutRegion,
  IApgPattern,
  IAriaDerivation,
  IBehavior,
  IBlueprint,
  ICatalogView,
  IChainStep,
  IEditorControlHint,
  IEditorDrop,
  IEditorExample,
  IEditorHints,
  IEditorResourceCommand,
  IFileRef,
  IFormBinding,
  ISubscriptionRun,
  IStoreDescriptor,
  IDescriptor,
  IEventDeclaration,
  IEventSubscription,
  IFragmentBody,
  IModifierEventKind,
  IModifierRef,
  IPropPlaceholder,
  IIssue,
  IJsonPatchOperation,
  IJsonSchema,
  IKindSchema,
  IPartAddress,
  IPartFacets,
  IPartNode,
  IPartTemplate,
  ISlotDeclaration,
  IStyleHookType
} from './types.ts'
