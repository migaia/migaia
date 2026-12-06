/**
 * Resource wiring emitter (`framework/react/emitters/resource.ts`): Emits built-in `ResourceRead`
 * instances with tag registration, cross-resource tag invalidation, progress-wired write wrappers,
 * and delegates `emit: '<engine>'` resources to plugin `IResourceEmitter`s.
 */
import {
  isSendStreamOp,
  isStreamOp,
  parseStoreRead,
  StreamFold,
  type IProject,
  type IResourceConfig,
  type IResourceStreamConfig,
  type IUnit
} from '@migaia/part-host'
import {
  ident,
  isExternalSourceStore,
  resourceEmitterOf,
  RUNTIME_CORE,
  spec,
  storeScopeOf,
  type Imports
} from '../layer-emitter.ts'

/** Stream settings copied verbatim into the generated `ResourceStream` options, in this order. */
const STREAM_OPTION_KEYS = [
  'maxItems',
  'parse',
  'events',
  'invalidatesTags',
  'retry',
  'transport',
  'protocols'
] as const

/**
 * Type arguments `<T, P>` of a stream's `ResourceStream`: `P` is the payload alias (or `unknown`,
 * or `string` for text); `T` is `P` for `replace`, an event list for `append`, and the fold's
 * return type otherwise.
 */
function streamTypeArgs(stream: IResourceStreamConfig, payload: string, fold: string): string {
  if (stream.fold === StreamFold.replace) return `${payload}, ${payload}`
  if (stream.fold === StreamFold.append) return `readonly IStreamEvent<${payload}>[], ${payload}`
  return `ReturnType<typeof ${fold}>, ${payload}`
}

/** Options object literal of a stream: the fold first, then the declared settings as JSON. */
function streamOptions(stream: IResourceStreamConfig, fold: string): string {
  /** Option entries. */
  const entries = [`fold: ${fold}`]
  for (const key of STREAM_OPTION_KEYS) {
    if (stream[key] !== undefined) entries.push(`${key}: ${JSON.stringify(stream[key])}`)
  }
  return `{ ${entries.join(', ')} }`
}

/**
 * Command object entries that send on the WebSocket streams of `config`: `<op>: async (message) =>
 * read_<rid>_<op>.send(message)`. SSE streams have none.
 */
function sendEntries(config: IResourceConfig, rid: string): string[] {
  /** Entries in declaration order. */
  const entries: string[] = []
  for (const op of Object.keys(config.streams ?? {})) {
    if (!Object.hasOwn(config.operations, op) || !isSendStreamOp(config, op)) continue
    entries.push(`${op}: async (message?: unknown) => { read_${rid}_${ident(op)}.send(message) }`)
  }
  return entries
}

/**
 * Emits one `read_<res>_<op>` `ResourceStream` per stream operation of `unit`, whatever engine the
 * resource uses: bindings read it like a read, and no write or engine call is ever made for it.
 */
function emitWiringStreams(
  unit: IUnit,
  config: IResourceConfig,
  rid: string,
  file: string,
  imports: Imports,
  body: string[]
): void {
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  /** Resource module specifier. */
  const source = spec(file, unit.file)
  for (const [op, stream] of Object.entries(config.streams ?? {})) {
    if (!Object.hasOwn(config.operations, op)) continue
    /** Suffix shared by the aliases of this operation. */
    const suffix = `${rid}_${ident(op)}`
    imports.add(source, `${config.operations[op]} as op_${suffix}`)
    imports.add(coreRuntime, 'ResourceStream')
    /** Payload type expression. */
    let payload = 'unknown'
    if (stream.parse === 'text') payload = 'string'
    else if (stream.payload !== undefined) {
      payload = `payload_${suffix}`
      imports.add(source, `type ${stream.payload} as ${payload}`)
    }
    /** Fold expression: a built-in name or the imported fold function. */
    let fold = JSON.stringify(stream.fold)
    if (stream.fold === StreamFold.append) imports.add(coreRuntime, 'type IStreamEvent')
    else if (stream.fold !== StreamFold.replace) {
      fold = `fold_${suffix}`
      imports.add(source, `${stream.fold} as ${fold}`)
    }
    body.push(
      `export const read_${suffix} = new ResourceStream<${streamTypeArgs(stream, payload, fold)}>(${JSON.stringify(`${unit.id}.${op}`)}, op_${suffix}, ${streamOptions(stream, fold)})`
    )
  }
}

/**
 * Emits resource reads, tag registrations, write wrappers, and plugin resource engines into
 * `wiring.ts`.
 */
export function emitWiringResources(
  project: IProject,
  resources: readonly IUnit[],
  file: string,
  imports: Imports,
  body: string[]
): void {
  if (resources.length === 0) return
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  body.push('', '// resources')
  for (const u of resources) {
    if (u.config.kind !== 'resource') continue
    /** Identifier-safe resource suffix. */
    const rid = ident(u.id)
    /** Resource config. */
    const config = u.config
    emitWiringStreams(u, config, rid, file, imports, body)
    /** Pluggable resource engine emitter when `config.emit` is specified. */
    const pluginEmitter = resourceEmitterOf(project, u.id)
    if (pluginEmitter !== undefined) {
      /** Index before plugin emission so we can verify `resource_<rid>` is exported. */
      const startIdx = body.length
      pluginEmitter.emitWiring({ project, unit: u, config: u.config, rid, file, imports, body })
      /** True if the plugin already emitted `export const resource_<rid>`. */
      let alreadyExported = false
      for (let i = startIdx; i < body.length; i += 1) {
        if (body[i].startsWith(`export const resource_${rid}`)) {
          alreadyExported = true
          break
        }
      }
      if (!alreadyExported) body.push(`export { resource_${rid} }`)
      /** Send entries the engine's command object lacks. */
      const sends = sendEntries(config, rid)
      if (sends.length > 0) body.push(`Object.assign(resource_${rid}, { ${sends.join(', ')} })`)
      continue
    }

    /** Read operations of this resource; streams are never reads. */
    const reads = new Set((u.config.reads ?? []).filter((op) => !isStreamOp(config, op)))
    /** Invalidation mapping from write op -> local read op names. */
    const invalidates = u.config.invalidates ?? {}
    /** Cache tags attached to read operations for cross-resource invalidation. */
    const readTags = u.config.tags ?? {}
    /** Cache tags invalidated across all resources after write operations succeed. */
    const writeInvalidatesTags = u.config.invalidatesTags ?? {}
    /** Emitted `read_<res>_<op>` variable names belonging to this resource. */
    const readVars: string[] = []
    /** Optional `PaginationController` variable emitted when `config.paginate` is declared. */
    let pageCtrlVar: string | undefined
    if (u.config.paginate !== undefined) {
      pageCtrlVar = `pageCtrl_${rid}`
      imports.add(coreRuntime, 'PaginationController')
      const opts =
        u.config.paginate.defaultSize !== undefined
          ? `{ defaultSize: ${u.config.paginate.defaultSize} }`
          : ''
      body.push(`export const ${pageCtrlVar} = new PaginationController(${opts})`)
      const resetFields = u.config.paginate.resetPageOn ?? []
      if (resetFields.length > 0) {
        const watcherExprs: string[] = []
        for (const entry of resetFields) {
          const { store, field } = parseStoreRead(entry)
          if (storeScopeOf(project, store) !== 'app') continue
          const sid = ident(store)
          const readFn = isExternalSourceStore(project, store)
            ? `store_${sid}.getState()`
            : `store_${sid}.get()`
          const valExpr = field ? `(${readFn} as any)?.[${JSON.stringify(field)}]` : readFn
          watcherExprs.push(`{ getValue: () => ${valExpr}, subscribe: store_${sid}.subscribe }`)
        }
        if (watcherExprs.length > 0) {
          body.push(`${pageCtrlVar}.bindResetWatchers([${watcherExprs.join(', ')}])`)
        }
      }
    }

    for (const op of reads) {
      const fn = u.config.operations[op]
      const alias = `op_${rid}_${ident(op)}`
      const readVar = `read_${rid}_${ident(op)}`
      imports.add(spec(file, u.file), `${fn} as ${alias}`)
      imports.add(coreRuntime, 'ResourceRead')
      imports.add(coreRuntime, 'callReadOp')
      readVars.push(readVar)
      const pageArg = pageCtrlVar !== undefined ? `, ${pageCtrlVar}` : ''
      body.push(
        `export const ${readVar} = new ResourceRead('${u.id}.${op}', (opCtx) => callReadOp(${alias}, opCtx)${pageArg})`
      )
      const opTags = readTags[op]
      if (opTags !== undefined && opTags.length > 0) {
        imports.add(coreRuntime, 'registerResourceTags')
        body.push(`registerResourceTags(${readVar}, ${JSON.stringify(opTags)})`)
      }
    }

    /** Property entries for the resource command object passed to effects. */
    const opEntries: string[] = []
    for (const [op, fn] of Object.entries(u.config.operations)) {
      if (isStreamOp(config, op)) continue
      const alias = `op_${rid}_${ident(op)}`
      imports.add(spec(file, u.file), `${fn} as ${alias}`)
      /** Post-write invalidation statements (local reads + cross-resource tags). */
      const after: string[] = (invalidates[op] ?? []).map(
        (r) => `void read_${rid}_${ident(r)}.refetch()`
      )
      const invTags = writeInvalidatesTags[op]
      if (invTags !== undefined && invTags.length > 0) {
        imports.add(coreRuntime, 'invalidateResourceTags')
        after.push(`invalidateResourceTags(${JSON.stringify(invTags)})`)
      }
      if (reads.has(op)) {
        imports.add(coreRuntime, 'callReadOp')
        imports.add(coreRuntime, 'createOpContext')
        opEntries.push(`${op}: () => callReadOp(${alias}, createOpContext())`)
      } else {
        imports.add(coreRuntime, 'runResourceWrite')
        const readsArray = `[${readVars.join(', ')}]`
        if (after.length === 0) {
          opEntries.push(
            `${op}: (args?: unknown) => runResourceWrite(${readsArray}, ${alias}, args)`
          )
        } else {
          opEntries.push(
            `${op}: async (args?: unknown) => { const result = await runResourceWrite(${readsArray}, ${alias}, args); ${after.join('; ')}; return result }`
          )
        }
      }
    }
    if (readVars.length > 0 && !('abort' in u.config.operations)) {
      opEntries.push(`abort: async () => { ${readVars.map((rv) => `${rv}.abort()`).join('; ')} }`)
    }
    if (pageCtrlVar !== undefined) {
      if (!('setPage' in u.config.operations)) {
        opEntries.push(`setPage: (index: number) => { ${pageCtrlVar}.setPage(index) }`)
      }
      if (!('setPageSize' in u.config.operations)) {
        opEntries.push(`setPageSize: (size: number) => { ${pageCtrlVar}.setPageSize(size) }`)
      }
    }
    opEntries.push(...sendEntries(config, rid))
    body.push(`export const resource_${rid} = { ${opEntries.join(', ')} }`)
  }
}
