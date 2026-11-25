/**
 * Canonical named pipeline declarations for `PartHost` (`@migaia/part-host/sdk`), mirroring the
 * `RpcFlowPoint` / `RpcFlowPipelines` pattern in `@migaia/rpc-host/sdk`.
 */
import { pipelineSpec, type IPipelineDefinitions, type IPipelineSpec } from '@migaia/plugin-host'
import type { ICodegenFinding } from '../codegen/check.ts'
import type { IGenerateOptions } from '../codegen/generate.ts'
import type { ICodegenGraph } from '../codegen/graph.ts'
import type { ICodegenProject } from '../codegen/scan.ts'

/** Canonical named pipeline points owned by `PartHost`. */
export const PartPipelinePoint = {
  scan: 'scan',
  graph: 'graph',
  check: 'check',
  emit: 'emit'
} as const

/** Key union of `PartHost` named pipelines. */
export type PartPipelinePoint = keyof typeof PartPipelinePoint

/** Payload flowing through the `scan` named pipeline. */
export type IPartScanPayload = {
  readonly root: string
  project: ICodegenProject
}

/** Payload flowing through the `graph` named pipeline. */
export type IPartGraphPayload = {
  readonly project: ICodegenProject
  graph: ICodegenGraph
}

/** Payload flowing through the `check` named pipeline. */
export type IPartCheckPayload = {
  readonly project: ICodegenProject
  readonly graph: ICodegenGraph
  readonly findings: ICodegenFinding[]
}

/** Payload flowing through the `emit` named pipeline (codegen capability). */
export type IPartEmitPayload = {
  readonly project: ICodegenProject
  readonly graph: ICodegenGraph
  readonly options: IGenerateOptions
  readonly files: Map<string, string>
}

/** Canonical synchronous pipeline declarations installed on every `PartHost`. */
export const PartPipelines: Readonly<{
  scan: IPipelineSpec<IPartScanPayload, 'sync'>
  graph: IPipelineSpec<IPartGraphPayload, 'sync'>
  check: IPipelineSpec<IPartCheckPayload, 'sync'>
  emit: IPipelineSpec<IPartEmitPayload, 'sync'>
}> = Object.freeze({
  [PartPipelinePoint.scan]: pipelineSpec<IPartScanPayload>()({ mode: 'sync' }),
  [PartPipelinePoint.graph]: pipelineSpec<IPartGraphPayload>()({ mode: 'sync' }),
  [PartPipelinePoint.check]: pipelineSpec<IPartCheckPayload>()({ mode: 'sync' }),
  [PartPipelinePoint.emit]: pipelineSpec<IPartEmitPayload>()({ mode: 'sync' })
})

/** Widened pipeline definitions alias matching `@migaia/plugin-host` public types. */
export const PART_HOST_PIPELINES: IPipelineDefinitions = PartPipelines
