# @migaia/part-contract

Runtime-neutral catalog command definitions, Stage 8 delivery models, and OpenAPI/HTTP descriptor types.

## Exports

- `@migaia/part-contract`:
  - Core plain-data shapes (`IJsonValue`, `IJsonObject`, `IJsonSchema`, `IIssue`, `IJsonPatchOperation`, `IDescriptor`)
  - OpenAPI / HTTP descriptor contracts (`HTTP_API_KIND`, `HttpMethod`, `HttpOperationKind`, `HttpBodyEncoding`, `IHttpOperation`, `IHttpApiDescriptor`)
  - Stage 8 delivery & tree diff contracts (`BuildStatus`, `IProjectTreeFile`, `IProjectVersion`, `IProjectDraft`, `ICheckpointVersion`, `IBuildArtifact`, `IEnvironmentPointer`, `IReleasePointer`, `ITreeDiff`, `diffJsonDocument`, `diffProjectTrees`, `hashBytes`, `isContentHash`, `isSafeProjectPath`, `isModuleName`)
  - Platform IDs, asset references, and audit record shapes (`isPlatformId`, `isScopedMaterialId`, `formatAssetRef`, `parseAssetRef`, `rewriteAssetRefs`, `IAuditRecord`)
- `@migaia/part-contract/commands`:
  - Catalog command definitions, JSON Schemas, exit levels, permissions, version references (`checkpoint:`, `tree:`, `env:`, `release:`, `label:`, `revision:`), version notes, and annotations.
