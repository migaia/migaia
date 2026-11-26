# @migaia/part-contract

Runtime-neutral catalog command definitions, Stage 8 delivery models, and OpenAPI/HTTP descriptor contracts.

- Main entry (`@migaia/part-contract`): plain-data types, OpenAPI/HTTP descriptor shapes (`IHttpApiDescriptor`, `IHttpOperation`), Stage 8 delivery & tree diff contracts (`IProjectTreeFile`, `IProjectVersion`, `IProjectDraft`, `ICheckpointVersion`, `IBuildArtifact`, `IEnvironmentPointer`, `IReleasePointer`, `ITreeDiff`, `diffJsonDocument`, `diffProjectTrees`), content hashing (`hashBytes`), platform IDs, asset references, and audit record shapes.
- Commands entry (`@migaia/part-contract/commands`): catalog command definitions, JSON Schemas, exit levels, permissions, version references, version notes, and annotations.
