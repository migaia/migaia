import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  HTTP_API_KIND,
  isScopedMaterialId,
  type IDescriptor,
  type IHttpApiDescriptor,
  type IHttpOperation
} from '@migaia/part-contract'
import type { IOpenApiImport } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from './failure.ts'
import { DATA_KINDS } from './materials.ts'
import { dropRequestDir, requestDir, runPartom } from './partom-runner.ts'
import { OrgText } from './text.ts'

/** Materials of one import: the interface table and the model descriptions, all checked. */
export type IImportedMaterials = {
  readonly table: IHttpApiDescriptor
  readonly models: readonly IDescriptor[]
}

/** One operation of the `partom import` report. */
type IReportOperation = {
  readonly operationId: string
  readonly file: string
  readonly name: string
}

/** Report fields of `partom import` the catalog reads. */
type IImportReport = {
  readonly written: readonly string[]
  readonly modelRefs: readonly { readonly ref: string; readonly file: string }[]
  readonly operations: readonly IReportOperation[]
  readonly uncertain: readonly { readonly pointer: string; readonly reason: string }[]
}

/** One issue of a refused import. */
type IImportIssue = { readonly path: string; readonly message: string }

/** Uncertain reason `partom import` reports for a reference outside the document. */
const EXTERNAL_REF = 'external-ref'

/** Ownership key `partom import` writes into generated JSON; never part of a stored material. */
const OWNERSHIP_KEY = '$partom'

/** Prefix of internal references. */
const LOCAL_REF = '#/'

/** Parsed OpenAPI document (JSON or YAML text), or `RESOURCE_IMPORT_REJECTED`. */
function parseDocument(input: IOpenApiImport): unknown {
  try {
    return input.format === 'json' ? JSON.parse(input.document) : Bun.YAML.parse(input.document)
  } catch (error) {
    throw new CatalogFailure(Code.resourceImportRejected, {
      cause: error,
      extra: { issues: [{ path: 'openapi.document', message: OrgText.importParse }] }
    })
  }
}

/** Refusal carrying import or check issues. */
function rejected(issues: readonly unknown[], cause?: unknown): CatalogFailure {
  return new CatalogFailure(Code.resourceImportRejected, {
    extra: { issues },
    ...(cause === undefined ? {} : { cause })
  })
}

/** A generated JSON description without the ownership key. */
function readGenerated(out: string, path: string): Record<string, unknown> {
  /** Parsed file. */
  const { [OWNERSHIP_KEY]: _owner, ...rest } = JSON.parse(
    readFileSync(join(out, path), 'utf8')
  ) as Record<string, unknown>
  return rest
}

/** Scope prefix of a material id (`w-shop.` of `w-shop.orders@1`). */
function prefixOf(id: string): string {
  return id.slice(0, id.indexOf('.') + 1)
}

/**
 * The interface table with id `id`: the requested operations (first occurrence of each
 * `operationId`, in request order) gathered from the generated tables. An `operationId` the report
 * lacks is an issue. Linear in the operations and the requested ids.
 */
function tableOf(
  out: string,
  report: IImportReport,
  id: string,
  requested: readonly string[],
  issues: IImportIssue[]
): IHttpApiDescriptor | undefined {
  /** Report operations by `operationId` (keeping the first occurrence of each duplicate). */
  const byId = new Map<string, IImportReport['operations'][number]>()
  for (const entry of report.operations)
    if (!byId.has(entry.operationId)) byId.set(entry.operationId, entry)
  /** Generated tables read so far, by file. */
  const tables = new Map<string, IHttpApiDescriptor>()
  /** Selected operations. */
  const operations: Record<string, IHttpOperation> = {}
  /** First table read, for the title and base URL. */
  let first: IHttpApiDescriptor | undefined
  requested.forEach((operationId, index) => {
    /** Report entry. */
    const entry = byId.get(operationId)
    if (entry === undefined) {
      issues.push({ path: `openapi.operations.${index}`, message: OrgText.importOperation })
      return
    }
    if (!tables.has(entry.file))
      tables.set(entry.file, readGenerated(out, entry.file) as unknown as IHttpApiDescriptor)
    /** Table of the operation. */
    const table = tables.get(entry.file) as IHttpApiDescriptor
    first ??= table
    operations[entry.name] = table.operations[entry.name] as IHttpOperation
  })
  if (first === undefined) return undefined
  return {
    kind: HTTP_API_KIND,
    id,
    ...(first.title === undefined ? {} : { title: first.title }),
    baseUrl: first.baseUrl,
    operations
  }
}

/** Walk state of the reference closure: the document, references seen and the work stack. */
type IClosureWalk = {
  readonly root: unknown
  readonly seen: Set<string>
  readonly stack: unknown[]
}

/** Target of an internal reference, read through own properties only; undefined when missing. */
function refTarget(root: unknown, ref: string): unknown {
  /** Current value along the pointer. */
  let current = root
  for (const raw of ref.slice(LOCAL_REF.length).split('/')) {
    /** Decoded segment. */
    const segment = raw.replaceAll('~1', '/').replaceAll('~0', '~')
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, segment))
      return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

/** Visits one value: pushes its children, and the target of an internal `$ref` seen first. */
function visitClosure(walk: IClosureWalk, value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) walk.stack.push(item)
    return
  }
  if (typeof value !== 'object' || value === null) return
  /** Record view. */
  const record = value as Record<string, unknown>
  if (
    typeof record.$ref === 'string' &&
    record.$ref.startsWith(LOCAL_REF) &&
    !walk.seen.has(record.$ref)
  ) {
    walk.seen.add(record.$ref)
    walk.stack.push(refTarget(walk.root, record.$ref))
  }
  for (const [key, child] of Object.entries(record)) if (key !== '$ref') walk.stack.push(child)
}

/**
 * Internal references reachable from the operations named in `operationIds` (their parameters,
 * path-level parameters, request bodies and responses), following `$ref` closure. One iterative
 * walk: every reference target is expanded once, so the work is linear in the document size.
 */
function reachableRefs(document: unknown, operationIds: readonly string[]): ReadonlySet<string> {
  /** Requested ids. */
  const wanted = new Set(operationIds)
  /** Walk state. */
  const walk: IClosureWalk = { root: document, seen: new Set(), stack: [] }
  /** Path items of the document. */
  const paths = (refTarget(document, `${LOCAL_REF}paths`) ?? {}) as Record<string, unknown>
  for (const item of Object.values(paths)) {
    if (typeof item !== 'object' || item === null) continue
    /** Whether an operation of the item is selected. */
    let selected = false
    for (const operation of Object.values(item as Record<string, unknown>))
      if (wanted.has((operation as { operationId?: string } | null)?.operationId ?? '')) {
        walk.stack.push(operation)
        selected = true
      }
    if (selected) walk.stack.push((item as { parameters?: unknown }).parameters)
  }
  while (walk.stack.length > 0) visitClosure(walk, walk.stack.pop())
  return walk.seen
}

/**
 * Generated model descriptions whose source schema is reachable (`reachable`), renamed into the
 * scope of `prefix`; unreachable models are not imported.
 */
function modelsOf(
  out: string,
  report: IImportReport,
  prefix: string,
  reachable: ReadonlySet<string>
): IDescriptor[] {
  /** Renamed descriptions. */
  const models: IDescriptor[] = []
  for (const entry of report.modelRefs) {
    if (!reachable.has(entry.ref)) continue
    /** Generated description. */
    const model = readGenerated(out, entry.file) as unknown as IDescriptor
    models.push({ ...model, id: `${prefix}${model.id}` })
  }
  return models
}

/** Finds every non-local `$ref` string anywhere inside a JSON value in O(n) iterative walk. */
function findExternalRefs(root: unknown): string[] {
  /** Collected non-local `$ref` values. */
  const found: string[] = []
  /** Iterative traversal stack. */
  const stack: unknown[] = [root]
  while (stack.length > 0) {
    /** Current visited node. */
    const value = stack.pop()
    if (Array.isArray(value)) {
      for (const item of value) stack.push(item)
      continue
    }
    if (typeof value !== 'object' || value === null) continue
    /** Plain object record. */
    const record = value as Record<string, unknown>
    if (typeof record.$ref === 'string' && !record.$ref.startsWith(LOCAL_REF))
      found.push(record.$ref)
    for (const child of Object.values(record)) stack.push(child)
  }
  return found
}

/**
 * Contract check of the imported descriptions: each must have a unique valid scoped id and data
 * kind, and the `http-api` table must carry a non-empty `baseUrl` and valid operation entries.
 */
async function checkMaterials(
  materials: IImportedMaterials,
  issues: IImportIssue[]
): Promise<void> {
  /** Ids seen. */
  const seen = new Set<string>()
  for (const descriptor of [materials.table, ...materials.models]) {
    if (seen.has(descriptor.id))
      issues.push({ path: descriptor.id, message: OrgText.importDuplicate })
    seen.add(descriptor.id)
    if (!isScopedMaterialId(descriptor.id)) issues.push({ path: descriptor.id, message: 'scope' })
    if (!DATA_KINDS.has(descriptor.kind))
      issues.push({ path: descriptor.id, message: `unsupported kind ${descriptor.kind}` })
  }
  if (typeof materials.table.baseUrl !== 'string' || materials.table.baseUrl.length === 0)
    issues.push({ path: `${materials.table.id}.baseUrl`, message: 'http-api.base-url' })
  if (
    typeof materials.table.operations !== 'object' ||
    materials.table.operations === null ||
    Object.keys(materials.table.operations).length === 0
  )
    issues.push({ path: `${materials.table.id}.operations`, message: 'http-api.operations' })
}

/** The checked materials of a finished `partom import` run, or `RESOURCE_IMPORT_REJECTED`. */
async function materialsOf(
  out: string,
  report: IImportReport,
  input: IOpenApiImport,
  document: unknown
): Promise<IImportedMaterials> {
  /** External references the generator found. */
  const refs = report.uncertain.filter((item) => item.reason === EXTERNAL_REF)
  if (refs.length > 0)
    throw rejected(refs.map((item) => ({ path: item.pointer, message: item.reason })))
  /** Collected issues. */
  const issues: IImportIssue[] = []
  /** The table. */
  const table = tableOf(out, report, input.id, input.operations, issues)
  if (table === undefined) throw rejected(issues)
  /** The materials. */
  const materials = {
    table,
    models: modelsOf(out, report, prefixOf(input.id), reachableRefs(document, input.operations))
  }
  await checkMaterials(materials, issues)
  if (issues.length > 0) throw rejected(issues)
  return materials
}

/**
 * Server-side OpenAPI import: refuses any `$ref` outside the document before running anything (no
 * network request is ever made), runs `partom import` in a request directory under the project
 * directory, then gathers the requested operations into one `http-api` table with id `input.id` and
 * renames the generated models reachable from those operations into the same scope. Every
 * description passes the contract checks; nothing is built. The child keeps only `PATH`, stops at
 * 60 seconds or on the call's abort, and the request directory is removed on every path. The first
 * failure rejects the whole import (`RESOURCE_IMPORT_REJECTED` with issues).
 */
export async function importResources(
  projectDir: string,
  input: IOpenApiImport,
  signal: AbortSignal
): Promise<IImportedMaterials> {
  /** Parsed document. */
  const document = parseDocument(input)
  /** External references. */
  const external = findExternalRefs(document)
  if (external.length > 0)
    throw rejected(external.map((ref) => ({ path: 'openapi.document', message: ref })))
  /** Request directory. */
  const dir = requestDir(projectDir, 'imports')
  try {
    /** Document file. */
    const file = join(dir, `openapi.${input.format}`)
    writeFileSync(file, input.document)
    /** Generated output root. */
    const out = join(dir, 'gen')
    /** Import child. */
    const run = await runPartom(['import', file, '--out', out], projectDir, signal)
    if (signal.aborted || run.stopped) throw new CatalogFailure(Code.commandDeadline)
    /** Parsed report. */
    let report: IImportReport
    try {
      report = JSON.parse(run.stdout) as IImportReport
    } catch (error) {
      throw rejected([{ path: 'openapi', message: run.stderr.slice(0, 500) }], error)
    }
    return await materialsOf(out, report, input, document)
  } finally {
    dropRequestDir(dir)
  }
}
