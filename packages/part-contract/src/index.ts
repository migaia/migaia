/**
 * `@migaia/part-contract`: runtime-neutral catalog command contracts, Stage 8 delivery model
 * (`IProjectVersion`, `IProjectDraft`, `ICheckpointVersion`, `IBuildArtifact`,
 * `IEnvironmentPointer`, `IReleasePointer`, `diffProjectTrees`, `diffJsonDocument`), asset and
 * audit primitives, JSON Schema helpers, and OpenAPI/HTTP descriptor types used by `partom
 * import`.
 */
export { isDescriptorId, splitDescriptorId } from './descriptor-id.ts'
export { EditorControl, MaterialCategory } from './editor-hints.ts'
export { ERROR_SOURCE, PartContractErrorCode, type IPartContractErrorCode } from './error-code.ts'
export { JsonSchemaText, PartContractErrorText } from './error-text.ts'
export { createPartContractError, type IPartContractError } from './errors.ts'
export {
  decodeHeaderText,
  encodeHeaderText,
  readTsFailure,
  TS_BROWSER_REQUEST_HEADERS,
  TS_BROWSER_RESPONSE_HEADERS,
  TS_REQUEST_ID_PATTERN,
  TsHeader,
  type ITsFailure,
  type ITsHeaderName
} from './http-headers.ts'
export { checkJsonValue, type IJsonMismatch } from './json-check.ts'
export { JsonStandardSchema } from './json-standard-schema.ts'
export { isPlatformId, isScopedMaterialId, PLATFORM_ID_PATTERN } from './platform-id.ts'
export {
  ASSET_REF_PATTERN,
  formatAssetRef,
  parseAssetRef,
  rewriteAssetRefs
} from './platform/assets.ts'
export {
  AuditAction,
  AuditCredential,
  AuditOutcome,
  type IAuditRecord,
  type IAuditTarget,
  type IAuthorKind,
  type IProvenance
} from './platform/audit.ts'
export {
  BuildStatus,
  CONTENT_HASH_PATTERN,
  diffJsonDocument,
  diffProjectTrees,
  hashBytes,
  isContentHash,
  isModuleName,
  isSafeProjectPath,
  TreeDiffStatus,
  type IBuildArtifact,
  type ICheckpointVersion,
  type IDiffOptions,
  type IEnvironmentPointer,
  type IJsonDocumentDiff,
  type IProjectDraft,
  type IProjectTreeFile,
  type IProjectVersion,
  type IReleasePointer,
  type ITreeDiff,
  type ITreeDiffEntry
} from './platform/delivery.ts'
export { isRecord } from './record.ts'
export {
  HTTP_API_KIND,
  HttpBodyEncoding,
  HttpMethod,
  HttpOperationKind,
  type IHttpApiDescriptor,
  type IHttpOperation
} from './request-layer.ts'
export {
  assertNoTransform,
  toCatalogSchema,
  validateArgs,
  type IStandardSchemaInput
} from './schema.ts'
export {
  IssueSeverity,
  type IDescriptor,
  type IIssue,
  type IJsonObject,
  type IJsonPatchOperation,
  type IJsonSchema,
  type IJsonValue
} from './types.ts'
