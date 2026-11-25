/**
 * `partom import <openapi> --out <dir>`: writes one `http-api` interface table per tag and one
 * `model` description per model, as JSON data.
 */
import { resolve } from 'node:path'
import { HttpOperationKind } from '@migaia/part-contract'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { generatedFiles } from './emit.ts'
import { planImport, type IImportPlan } from './mapping.ts'
import { readOpenApi, type IUncertain } from './openapi.ts'
import { staleFiles, WriteOutcome, writeGenerated } from './ownership.ts'
import { ImportReason } from './text.ts'

/** One operation of the report: the OpenAPI `operationId`, its table file and operation name. */
export type IImportedOperation = {
  readonly operationId: string
  readonly file: string
  readonly name: string
}

/** One model of the report: the internal `$ref` of its source schema and its file. */
export type IImportedModel = { readonly ref: string; readonly file: string }

/** Report printed on stdout. */
export type IImportReport = {
  readonly models: number
  readonly apis: number
  readonly reads: number
  readonly writes: number
  readonly operations: readonly IImportedOperation[]
  readonly modelRefs: readonly IImportedModel[]
  readonly written: string[]
  readonly unchanged: string[]
  readonly takenOver: string[]
  readonly stale: string[]
  readonly uncertain: readonly { readonly pointer: string; readonly reason: string }[]
}

/** Uncertain items with duplicates (same pointer and reason) removed, first occurrence kept. */
function distinct(items: readonly IUncertain[]): IUncertain[] {
  /** Keys already kept. */
  const seen = new Set<string>()
  /** Kept items. */
  const kept: IUncertain[] = []
  for (const item of items) {
    /** Identity of the item. */
    const key = `${item.reason}\u0000${item.pointer}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(item)
  }
  return kept
}

/** Empty report of a plan: counts, the operations named by `operationId` and the model sources. */
function reportOf(plan: IImportPlan): IImportReport {
  /** Counts and named operations. */
  const report = {
    models: plan.models.length,
    apis: plan.tables.length,
    reads: 0,
    writes: 0,
    operations: [] as IImportedOperation[],
    modelRefs: plan.models.map((model) => ({ ref: model.ref, file: model.file }))
  }
  for (const table of plan.tables)
    for (const entry of table.operations) {
      if (entry.operation.kind === HttpOperationKind.read) report.reads += 1
      else report.writes += 1
      if (entry.operationId !== undefined)
        report.operations.push({
          operationId: entry.operationId,
          file: table.file,
          name: entry.name
        })
    }
  return { ...report, written: [], unchanged: [], takenOver: [], stale: [], uncertain: [] }
}

/** Runs the import and prints the report; exits 0 even with uncertain items. */
export function importCommand(args: IArgs): number {
  /** Output directory. */
  const out = flag(args, '--out')
  /** Input document. */
  const input = args.positional[1]
  if (out === undefined || input === undefined)
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  /** Import plan. */
  const plan = planImport(readOpenApi(resolve(input)))
  /** Report being filled. */
  const report = reportOf(plan)
  /** Paths generated in this run. */
  const current = new Set<string>()
  for (const file of generatedFiles(plan)) {
    current.add(file.path)
    /** Outcome of the write. */
    const outcome = writeGenerated(out, file.path, file.body)
    if (outcome === WriteOutcome.outside)
      plan.uncertain.push({ pointer: '', reason: ImportReason.pathOutside })
    else report[outcome].push(file.path)
  }
  report.stale.push(...staleFiles(out, current))
  console.log(JSON.stringify({ ...report, uncertain: distinct(plan.uncertain) }))
  return ExitCode.ok
}
