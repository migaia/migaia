/**
 * Ahooks `useRequest` resource engine plugin (`plugins/query-ahooks/plugin.ts`). Registers
 * `resourceEmitters.ahooks` emitting native `useRequest`-backed read hooks and mutation runners
 * wired to the key/tag invalidation event bus.
 */
import type {
  IPartPlugin,
  IResourceEmitter,
  IResourceReadEmitArgs,
  IResourceWiringCtx
} from '@migaia/part-host'
import { isStreamOp } from '@migaia/part-host'
import { ident, spec } from '@migaia/part-host/emit'
const RUNTIME_CORE = '@migaia/part-runtime'

/** Absolute path to the ahooks query runtime module. */
const RUNTIME_PATH = '@migaia/part-plugin-query-ahooks/runtime'

/**
 * Resolves a read invalidation target (`'list'` or `'other.list'`) to its canonical `<res>.<op>`
 * key.
 */
function resolveReadKey(resourceId: string, targetRef: string): string {
  return targetRef.includes('.') ? targetRef : `${resourceId}.${targetRef}`
}

/** Emits ahooks `useRequest`-backed read/write hooks and `resource_<rid>` runners into `wiring.ts`. */
function emitAhooksWiring(ctx: IResourceWiringCtx): void {
  const { unit, config, rid, file, imports, body } = ctx
  /** Import specifier for `framework/core/index.ts`. */
  const coreSpec = spec(file, RUNTIME_CORE)
  /** Import specifier for `plugins/query-ahooks/runtime.ts`. */
  const runtimeSpec = spec(file, RUNTIME_PATH)
  /** Set of declared read operation names on this resource. */
  const reads = new Set(config.reads ?? [])
  /** Map from write op -> invalidated read operation refs. */
  const invalidates = config.invalidates ?? {}
  /** Map from read op -> declared cache tags. */
  const readTagsMap = config.tags ?? {}
  /** Map from write op -> invalidated cache tags. */
  const invalidatesTags = config.invalidatesTags ?? {}

  for (const op of reads) {
    /** Named export of the read function in the resource unit file. */
    const fn = config.operations[op]
    if (fn === undefined) continue
    /** Identifier-safe operation alias. */
    const alias = `op_${rid}_${ident(op)}`
    /** Emitted React read hook name consumed by generated pages. */
    const hookName = `useRead_${rid}_${ident(op)}`
    /** Canonical `<resource>.<op>` read key on the invalidation bus. */
    const readKey = `${unit.id}.${op}`
    /** Cache tags subscribed by this read hook. */
    const tags = readTagsMap[op] ?? []

    imports.add(spec(file, unit.file), `${fn} as ${alias}`)
    imports.add(runtimeSpec, 'useAhooksRead')

    body.push(
      `export function ${hookName}() {`,
      `  return useAhooksRead({ key: ${JSON.stringify(readKey)}, fn: ${alias}, tags: ${JSON.stringify(tags)} })`,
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

    /** Canonical `<resource>.<op>` keys refreshed after this write succeeds. */
    const invKeys = (invalidates[op] ?? []).map((target) => resolveReadKey(unit.id, target))
    /** Cache tags refreshed after this write succeeds. */
    const invTags = invalidatesTags[op] ?? []
    /** Canonical write operation key for error diagnostics. */
    const writeKey = `${unit.id}.${op}`
    /** Emitted React write hook backed by ahooks manual `useRequest`. */
    const writeHookName = `useWrite_${rid}_${ident(op)}`

    imports.add(runtimeSpec, 'useAhooksWrite')
    imports.add(runtimeSpec, 'runAhooksWrite')

    body.push(
      `export function ${writeHookName}() {`,
      `  return useAhooksWrite({ key: ${JSON.stringify(writeKey)}, fn: ${alias}, invalidates: ${JSON.stringify(invKeys)}, invalidatesTags: ${JSON.stringify(invTags)} })`,
      '}'
    )
    opEntries.push(
      `${op}: (args?: unknown) => runAhooksWrite({ key: ${JSON.stringify(writeKey)}, fn: ${alias}, invalidates: ${JSON.stringify(invKeys)}, invalidatesTags: ${JSON.stringify(invTags)} }, args)`
    )
  }
  body.push(`const resource_${rid} = { ${opEntries.join(', ')} }`)
}

/** Emits a React hook expression reading an ahooks-backed resource snapshot (or selected field). */
function emitAhooksRead(args: IResourceReadEmitArgs): string {
  /** Generated read hook identifier exported from `wiring.ts`. */
  const hookName = `useRead_${ident(args.resourceId)}_${ident(args.op)}`
  args.imports.add(spec(args.file, args.wiringFile), hookName)
  if (args.fieldPath === undefined) return `${hookName}()`
  args.imports.add(spec(args.file, RUNTIME_CORE), 'type ISnapshot')
  /** Hoisted snapshot field selector identifier. */
  const selName = args.selectors.resourceField(args.fieldPath)
  return `${selName}(${hookName}())`
}

/** Pluggable ahooks `useRequest` resource emitter registered under `'ahooks'`. */
export const ahooksResourceEmitter: IResourceEmitter = {
  name: 'ahooks',
  emitWiring: emitAhooksWiring,
  emitRead: emitAhooksRead
}

/** Default plugin descriptor loaded from `plugins/query-ahooks/plugin.json`. */
const queryAhooksPlugin: IPartPlugin = {
  name: 'query-ahooks',
  resourceEmitters: {
    ahooks: ahooksResourceEmitter
  }
}

export default queryAhooksPlugin
