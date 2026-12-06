/**
 * TanStack Query resource engine plugin (`plugins/query-tanstack/plugin.ts`). Registers
 * `resourceEmitters.tanstack` emitting native `@tanstack/react-query` `useQuery` reads (with
 * `queryKey` + tag metadata), `useMutation` / imperative mutation wrappers invalidating declared
 * `invalidates` & `invalidatesTags` via `queryClient.invalidateQueries`, and declaring
 * `TanstackQueryProvider` as a root app wrapper.
 */
import type {
  IAppRootWrapper,
  IPartPlugin,
  IResourceEmitter,
  IResourceReadEmitArgs,
  IResourceWiringCtx
} from '@migaia/part-host'
import { isStreamOp } from '@migaia/part-host'
import { ident, spec } from '@migaia/part-host/emit'
const RUNTIME_CORE = '@migaia/part-runtime'

/** Absolute path to the TanStack Query React runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-query-tanstack/runtime'

/** Root app Provider wrapper contributed whenever a project uses `emit: 'tanstack'`. */
const TANSTACK_APP_WRAPPERS: readonly IAppRootWrapper[] = [
  { modulePath: RUNTIME_PATH, component: 'TanstackQueryProvider' }
]

/** Formats a target read reference (`'list'` or `'other.list'`) as a TanStack `queryKey` tuple. */
function formatQueryKeyTuple(resourceId: string, targetRef: string): string {
  /** Dot offset separating `<resource>.<op>` when targeting another resource. */
  const dotIdx = targetRef.indexOf('.')
  if (dotIdx > 0) {
    /** Cross-resource target id. */
    const targetRes = targetRef.slice(0, dotIdx)
    /** Cross-resource target read operation name. */
    const targetOp = targetRef.slice(dotIdx + 1)
    return `[${JSON.stringify(targetRes)}, ${JSON.stringify(targetOp)}]`
  }
  return `[${JSON.stringify(resourceId)}, ${JSON.stringify(targetRef)}]`
}

/**
 * Emits TanStack Query reads (`useQuery`), mutations (`useMutation`), and `resource_<rid>` into
 * `wiring.ts`.
 */
function emitTanstackWiring(ctx: IResourceWiringCtx): void {
  const { unit, config, rid, file, imports, body } = ctx
  /** Import specifier for `framework/core/index.ts`. */
  const coreSpec = spec(file, RUNTIME_CORE)
  /** Import specifier for `plugins/query-tanstack/runtime.tsx`. */
  const runtimeSpec = spec(file, RUNTIME_PATH)
  /** Set of declared read operation names on this resource. */
  const reads = new Set(config.reads ?? [])
  /** Map from write op -> invalidated read operation refs. */
  const invalidates = config.invalidates ?? {}
  /** Map from read op -> declared cache tags. */
  const readTagsMap = config.tags ?? {}
  /** Map from write op -> invalidated cache tags. */
  const invalidatesTags = config.invalidatesTags ?? {}
  /** Emitted `queryKey_<rid>_<op>` identifiers for read operations. */
  const queryKeyVars: string[] = []

  for (const op of reads) {
    /** Named export of the read function in the resource unit file. */
    const fn = config.operations[op]
    if (fn === undefined) continue
    /** Identifier-safe operation alias. */
    const alias = `op_${rid}_${ident(op)}`
    /** Emitted queryKey constant name. */
    const keyVar = `queryKey_${rid}_${ident(op)}`
    /** Emitted React hook name consumed by generated pages. */
    const hookName = `useRead_${rid}_${ident(op)}`
    /** Cache tags attached to this read query's `meta.tags`. */
    const tags = readTagsMap[op] ?? []

    imports.add(spec(file, unit.file), `${fn} as ${alias}`)
    imports.add('@tanstack/react-query', 'useQuery')
    imports.add(coreSpec, 'callReadOp')
    imports.add(coreSpec, 'createOpContext')
    imports.add(runtimeSpec, 'useNormalizedTanstackSnapshot')
    queryKeyVars.push(keyVar)

    body.push(
      `export const ${keyVar} = [${JSON.stringify(unit.id)}, ${JSON.stringify(op)}] as const`
    )
    body.push(
      `export function ${hookName}() {`,
      `  const query = useQuery({ queryKey: ${keyVar}, queryFn: ({ signal }) => callReadOp(${alias}, createOpContext(signal)), meta: { tags: ${JSON.stringify(tags)} } })`,
      `  return useNormalizedTanstackSnapshot(${JSON.stringify(`${unit.id}.${op}`)}, query)`,
      '}'
    )
  }

  /** Property entries assembled into `const resource_<rid> = { ... }` for effects. */
  const opEntries: string[] = []
  for (const [op, fn] of Object.entries(config.operations)) {
    if (isStreamOp(config, op)) continue
    /** Identifier-safe operation alias. */
    const alias = `op_${rid}_${ident(op)}`
    imports.add(spec(file, unit.file), `${fn} as ${alias}`)

    if (reads.has(op)) {
      imports.add(coreSpec, 'callReadOp')
      imports.add(coreSpec, 'createOpContext')
      opEntries.push(`${op}: () => callReadOp(${alias}, createOpContext())`)
      continue
    }

    /** Target read queryKey tuples invalidated after this write succeeds. */
    const invKeys = (invalidates[op] ?? []).map((target) => formatQueryKeyTuple(unit.id, target))
    /** Target cache tags invalidated after this write succeeds. */
    const invTags = invalidatesTags[op] ?? []
    /** Array literal of invalidated queryKeys. */
    const keysExpr = `[${invKeys.join(', ')}]`
    /** Serialized tag array literal. */
    const tagsExpr = JSON.stringify(invTags)
    /** Native React `useMutation` hook name for this write operation. */
    const mutHookName = `useMutation_${rid}_${ident(op)}`

    imports.add('@tanstack/react-query', 'useMutation')
    imports.add('@tanstack/react-query', 'useQueryClient')
    imports.add(coreSpec, 'callWriteOp')
    imports.add(coreSpec, 'createOpContext')
    imports.add(runtimeSpec, 'invalidateTanstackTargets')

    body.push(
      `export function ${mutHookName}() {`,
      `  const queryClient = useQueryClient()`,
      `  return useMutation({ mutationFn: (args?: unknown) => callWriteOp(${alias}, args, createOpContext()), onSuccess: () => invalidateTanstackTargets(queryClient, ${keysExpr}, ${tagsExpr}) })`,
      '}'
    )

    if (invKeys.length === 0 && invTags.length === 0) {
      opEntries.push(`${op}: (args?: unknown) => callWriteOp(${alias}, args, createOpContext())`)
    } else {
      imports.add(runtimeSpec, 'runTanstackMutation')
      opEntries.push(
        `${op}: (args?: unknown) => runTanstackMutation({ fn: ${alias}, invalidates: ${keysExpr}, invalidatesTags: ${tagsExpr} }, args)`
      )
    }
  }

  if (queryKeyVars.length > 0 && !('abort' in config.operations)) {
    imports.add(runtimeSpec, 'defaultQueryClient')
    /** Cancel calls for every read queryKey owned by this resource. */
    const cancels = queryKeyVars
      .map((kv) => `defaultQueryClient.cancelQueries({ queryKey: ${kv} })`)
      .join(', ')
    opEntries.push(`abort: async () => { await Promise.all([${cancels}]) }`)
  }
  body.push(`const resource_${rid} = { ${opEntries.join(', ')} }`)
}

/** Emits a React hook expression reading a TanStack-backed resource snapshot (or selected field). */
function emitTanstackRead(args: IResourceReadEmitArgs): string {
  /** Generated read hook identifier exported from `wiring.ts`. */
  const hookName = `useRead_${ident(args.resourceId)}_${ident(args.op)}`
  args.imports.add(spec(args.file, args.wiringFile), hookName)
  if (args.fieldPath === undefined) return `${hookName}()`
  args.imports.add(spec(args.file, RUNTIME_CORE), 'type ISnapshot')
  /** Hoisted snapshot field selector identifier. */
  const selName = args.selectors.resourceField(args.fieldPath)
  return `${selName}(${hookName}())`
}

/** Pluggable TanStack Query resource emitter registered under `'tanstack'`. */
export const tanstackResourceEmitter: IResourceEmitter = {
  name: 'tanstack',
  emitWiring: emitTanstackWiring,
  emitRead: emitTanstackRead,
  appRootWrappers: TANSTACK_APP_WRAPPERS
}

/** Default plugin descriptor loaded from `plugins/query-tanstack/plugin.json`. */
const queryTanstackPlugin: IPartPlugin = {
  name: 'query-tanstack',
  resourceEmitters: {
    tanstack: tanstackResourceEmitter
  }
}

export default queryTanstackPlugin
