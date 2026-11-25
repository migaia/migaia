/**
 * Resource wiring emitter (`framework/react/emitters/resource.ts`, State R8): Emits built-in
 * `ResourceRead` instances with tag registration, cross-resource tag invalidation, progress-wired
 * write wrappers, and delegates `emit: '<engine>'` resources to plugin `IResourceEmitter`s.
 */
import { parseStoreRead, type IProject, type IUnit } from '@migaia/part-host'
import {
  ident,
  isExternalSourceStore,
  resourceEmitterOf,
  RUNTIME_CORE,
  spec,
  storeScopeOf,
  type Imports
} from '../layer-emitter.ts'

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
      continue
    }

    /** Set of read operation names on this resource. */
    const reads = new Set(u.config.reads ?? [])
    /** Invalidation mapping from write op -> local read op names. */
    const invalidates = u.config.invalidates ?? {}
    /** Cache tags attached to read operations for cross-resource invalidation. */
    const readTags = u.config.tags ?? {}
    /** Cache tags invalidated across all resources after write operations succeed. */
    const writeInvalidatesTags = u.config.invalidatesTags ?? {}
    /** Emitted `read_<res>_<op>` variable names belonging to this resource. */
    const readVars: string[] = []
    /**
     * Optional `PaginationController` variable emitted when `config.paginate` is declared (State
     * R16).
     */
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
    body.push(`export const resource_${rid} = { ${opEntries.join(', ')} }`)
  }
}
