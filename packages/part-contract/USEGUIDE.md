# @migaia/part-contract 使用指南

运行时中立的目录命令定义、Stage 8 交付模型与 OpenAPI/HTTP 描述符契约。

## 导出入口

- `@migaia/part-contract`：
  - 基础数据结构（`IJsonValue`、`IJsonObject`、`IJsonSchema`、`IIssue`、`IJsonPatchOperation`、`IDescriptor`）
  - OpenAPI / HTTP 描述符契约（`HTTP_API_KIND`、`HttpMethod`、`HttpOperationKind`、`HttpBodyEncoding`、`IHttpOperation`、`IHttpApiDescriptor`）
  - Stage 8 交付与项目文件树差异契约（`BuildStatus`、`IProjectTreeFile`、`IProjectVersion`、`IProjectDraft`、`ICheckpointVersion`、`IBuildArtifact`、`IEnvironmentPointer`、`IReleasePointer`、`ITreeDiff`、`diffJsonDocument`、`diffProjectTrees`、`hashBytes`、`isContentHash`、`isSafeProjectPath`、`isModuleName`）
  - 平台 ID、资源引用与审计记录（`isPlatformId`、`isScopedMaterialId`、`formatAssetRef`、`parseAssetRef`、`rewriteAssetRefs`、`IAuditRecord`）
- `@migaia/part-contract/commands`：
  - 目录命令表、输入输出 JSON Schema、入口层级、权限要求、版本引用（`checkpoint:`、`tree:`、`env:`、`release:`、`label:`、`revision:`）、版本说明与批注。
