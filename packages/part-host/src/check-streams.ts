/**
 * Contract check of resource stream operations (`STREAM_OP_INVALID`): every `streams` entry must
 * name a non-read operation, a known fold and, for `append`, a positive `maxItems`; tags and
 * invalidation maps must not treat a stream as a read or write. Page steps and loaders are checked
 * where they are resolved (`graph-steps.ts`, `check-units.ts`).
 */
import type { IFinding } from './check.ts'
import {
  isSendStreamOp,
  isStreamOp,
  StreamFold,
  StreamTransport,
  type IResourceConfig,
  type IResourceStreamConfig
} from './define.ts'
import { HostErrorCode } from './error-code.ts'
import { unitKey, type IProject, type IUnit } from './scan.ts'
import { hostErrorText, streamRuleText } from './text.ts'

/** Built-in fold names; any other `fold` must be a value export of the resource module. */
const BUILT_IN_FOLDS: ReadonlySet<string> = new Set(Object.values(StreamFold))

/** Valid transport names. */
const TRANSPORTS: ReadonlySet<string> = new Set(Object.values(StreamTransport))

/** Pushes one `STREAM_OP_INVALID` error for `op` of `unit`. */
function report(unit: IUnit, op: string, detail: string, findings: IFinding[]): void {
  findings.push({
    level: 'error',
    path: unit.path,
    code: HostErrorCode.STREAM_OP_INVALID,
    message: `[${HostErrorCode.STREAM_OP_INVALID}] ${hostErrorText.streamOpInvalid(unit.id, op, detail)}`
  })
}

/** Checks the `streams` entries themselves: operation, read overlap, fold and bound. */
function checkEntries(unit: IUnit, config: IResourceConfig, findings: IFinding[]): void {
  /** Declared reads for O(1) overlap checks. */
  const reads = new Set(config.reads ?? [])
  for (const [op, stream] of Object.entries(config.streams ?? {})) {
    if (!Object.hasOwn(config.operations, op))
      report(unit, op, streamRuleText.notOperation, findings)
    if (reads.has(op)) report(unit, op, streamRuleText.alsoRead, findings)
    if (!BUILT_IN_FOLDS.has(stream.fold) && !unit.exports.has(stream.fold))
      report(unit, op, streamRuleText.foldMissing(stream.fold), findings)
    if (
      stream.fold === StreamFold.append &&
      !(Number.isInteger(stream.maxItems) && (stream.maxItems ?? 0) > 0)
    )
      report(unit, op, streamRuleText.appendUnbounded, findings)
    checkTransport(unit, op, stream, findings)
  }
}

/** Checks the transport of one stream and the fields only one transport accepts. */
function checkTransport(
  unit: IUnit,
  op: string,
  stream: IResourceStreamConfig,
  findings: IFinding[]
): void {
  /** Declared transport; `sse` when left out. */
  const transport: unknown = stream.transport ?? StreamTransport.sse
  if (typeof transport !== 'string' || !TRANSPORTS.has(transport)) {
    report(unit, op, streamRuleText.transportUnknown(String(transport)), findings)
    return
  }
  if (transport === StreamTransport.websocket) {
    if (stream.events !== undefined) report(unit, op, streamRuleText.eventsOnWebSocket, findings)
    /** Declared sub-protocols. */
    const protocols: unknown = stream.protocols
    if (
      protocols !== undefined &&
      !(Array.isArray(protocols) && protocols.every((p) => typeof p === 'string'))
    )
      report(unit, op, streamRuleText.protocolsNotStrings, findings)
    return
  }
  if (stream.protocols !== undefined)
    report(unit, op, streamRuleText.websocketOnly('protocols'), findings)
  if (stream.send !== undefined) report(unit, op, streamRuleText.websocketOnly('send'), findings)
}

/** Checks that `map` neither keys by a stream nor, when `values` is set, points at one. */
function checkOpMap(
  unit: IUnit,
  config: IResourceConfig,
  map: Readonly<Record<string, readonly string[]>> | undefined,
  field: string,
  values: boolean,
  findings: IFinding[]
): void {
  for (const [op, targets] of Object.entries(map ?? {})) {
    if (isStreamOp(config, op)) report(unit, op, streamRuleText.usedIn(field), findings)
    if (!values) continue
    for (const target of targets)
      if (isStreamOp(config, target)) report(unit, target, streamRuleText.usedIn(field), findings)
  }
}

/** Reports every misuse of stream operations inside resource `unit`. */
export function checkResourceStreams(
  unit: IUnit,
  config: IResourceConfig,
  findings: IFinding[]
): void {
  if (config.streams === undefined) return
  checkEntries(unit, config, findings)
  checkOpMap(unit, config, config.tags, 'tags', false, findings)
  checkOpMap(unit, config, config.invalidates, 'invalidates', true, findings)
  checkOpMap(unit, config, config.invalidatesTags, 'invalidatesTags', false, findings)
}

/**
 * Problem text when page `resource` step `reference` (`<resource>.<op>`) calls an SSE stream, which
 * has no call form; `undefined` for any other target, a WebSocket stream (the call sends) included.
 * Unknown resources are reported elsewhere.
 */
export function streamStepProblem(project: IProject, reference: string): string | undefined {
  /** Separator between resource id and operation. */
  const dot = reference.indexOf('.')
  if (dot <= 0) return undefined
  /** Resource id. */
  const resId = reference.slice(0, dot)
  /** Operation name. */
  const op = reference.slice(dot + 1)
  /** Resource config, when the unit exists. */
  const config = project.units.get(unitKey('resource', resId))?.config
  if (config?.kind !== 'resource' || !isStreamOp(config, op) || isSendStreamOp(config, op))
    return undefined
  return `[${HostErrorCode.STREAM_OP_INVALID}] ${hostErrorText.streamOpInvalid(resId, op, streamRuleText.usedIn('a resource step'))}`
}
