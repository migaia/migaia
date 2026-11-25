/**
 * Emits `wiring.ts` and optional `query-client.ts` for `@migaia/part-plugin-react/codegen`.
 *
 * Handles interchangeable store engines (`builtin` | `zustand` | `jotai` | custom), interchangeable
 * resource engines (`builtin` | `tanstack` | `ahooks` with single reads, parallel query groups,
 * mutations + invalidation, and WS/SSE streams), derives, reusable forms (`FormRuntime`), effects,
 * dynamic React Contexts, and i18n catalogs.
 */
import type {
  ICodegenProject,
  ICodegenUnit,
  IFormCodegenConfig,
  IResourceCodegenConfig,
  IStoreCodegenConfig
} from '@migaia/part-host/codegen'
import {
  ENGINE_RUNTIME_SPECIFIERS,
  fileHeader,
  ident,
  ImportCollector,
  relativeSpec,
  resolveResourceEngine,
  resolveStoreEngine,
  summarizeResourceEngines,
  unitImportSpec,
  type IProjectResourceEngineSummary
} from './shared.ts'

/** Emits a `Store` declaration honoring unit/project store engine selection. */
function emitStoreUnit(
  project: ICodegenProject,
  unit: ICodegenUnit,
  config: IStoreCodegenConfig,
  file: string,
  runtimeCore: string,
  imports: ImportCollector,
  lines: string[]
): void {
  imports.add(runtimeCore, 'Store')
  /** Aliased initial constant name. */
  const initName = `init_${ident(unit.id)}`
  imports.add(unitImportSpec(file, unit), `${config.initial} as ${initName}`)
  /** Options object entries. */
  const opts: string[] = []
  if (config.persist) {
    opts.push(
      `persist: { key: ${JSON.stringify(`part:${project.info.org}/${project.info.project}:${unit.id}`)}, storage: ${JSON.stringify(config.persist.storage)}, version: ${config.persist.version} }`
    )
  }
  /** Effective store engine. */
  const engine = resolveStoreEngine(project, config)
  if (engine.kind === 'zustand') {
    imports.add(runtimeCore, 'createZustandStoreEngine')
    opts.push(`engine: createZustandStoreEngine(${initName})`)
  } else if (engine.kind === 'jotai') {
    imports.add(runtimeCore, 'createJotaiStoreEngine')
    opts.push(`engine: createJotaiStoreEngine(${initName})`)
  } else if (engine.kind === 'custom') {
    /** Aliased custom store engine export. */
    const engName = `engine_${ident(unit.id)}`
    imports.add(unitImportSpec(file, unit), `${engine.exportName} as ${engName}`)
    opts.push(`engine: ${engName}`)
  }
  /** Optional second constructor argument. */
  const optArg = opts.length > 0 ? `, { ${opts.join(', ')} }` : ''
  lines.push(`/** Store "${unit.id}" (${unit.path}). */`)
  lines.push(`export const store_${ident(unit.id)} = new Store(${initName}${optArg})`)
}

/** Emits a `Resource` unit wired to `builtin` (`ResourceRead`), `tanstack`, or `ahooks`. */
function emitResourceUnit(
  project: ICodegenProject,
  unit: ICodegenUnit,
  config: IResourceCodegenConfig,
  file: string,
  queryClientFile: string,
  runtimeCore: string,
  imports: ImportCollector,
  lines: string[],
  summary: IProjectResourceEngineSummary,
  emittedClients: { tanstack: boolean; ahooks: boolean }
): void {
  /** Resolved resource engine (`builtin` | `tanstack` | `ahooks`). */
  const resEngine = resolveResourceEngine(project, config)
  /** Set of declared read operation names for O(1) classification. */
  const readSet = new Set(config.reads ?? [])

  if (resEngine === 'tanstack' || resEngine === 'ahooks') {
    /** Binding factory name for the selected query engine. */
    const factoryName =
      resEngine === 'tanstack' ? 'createTanstackResourceBindings' : 'createAhooksResourceBindings'
    /** Engine runtime package specifier. */
    const engineSpec =
      resEngine === 'tanstack'
        ? ENGINE_RUNTIME_SPECIFIERS.queryTanstack
        : ENGINE_RUNTIME_SPECIFIERS.queryAhooks
    imports.add(engineSpec, factoryName)

    /** Client identifier passed into the resource bindings factory. */
    let clientVar: string
    if (resEngine === 'tanstack') {
      clientVar = 'tanstackQueryClient'
      if (!emittedClients.tanstack) {
        emittedClients.tanstack = true
        if (summary.primary !== 'ahooks') {
          imports.add(relativeSpec(file, queryClientFile), 'queryClient as tanstackQueryClient')
        } else {
          imports.add(ENGINE_RUNTIME_SPECIFIERS.queryTanstack, 'createTanstackQueryClient')
          lines.push(`/** Dedicated TanStack QueryClient for mixed-engine resources. */`)
          lines.push(`export const tanstackQueryClient = createTanstackQueryClient()`)
        }
      }
    } else {
      clientVar = 'ahooksQueryClient'
      if (!emittedClients.ahooks) {
        emittedClients.ahooks = true
        if (summary.primary === 'ahooks' || !summary.hasTanstack) {
          imports.add(relativeSpec(file, queryClientFile), 'queryClient as ahooksQueryClient')
        } else {
          imports.add(ENGINE_RUNTIME_SPECIFIERS.queryAhooks, 'createAhooksQueryClient')
          lines.push(`/** Dedicated AhooksQueryClient for mixed-engine resources. */`)
          lines.push(`export const ahooksQueryClient = createAhooksQueryClient()`)
        }
      }
    }

    /** Operation entries forwarded to the query bindings bundle. */
    const opEntries: string[] = []
    for (const [op, fn] of Object.entries(config.operations)) {
      /** Aliased operation export. */
      const alias = `op_${ident(unit.id)}_${ident(op)}`
      imports.add(unitImportSpec(file, unit), `${fn} as ${alias}`)
      opEntries.push(`    ${JSON.stringify(op)}: ${alias}`)
    }
    /** Optional invalidates clause literal. */
    const invClause =
      config.invalidates && Object.keys(config.invalidates).length > 0
        ? `,\n  invalidates: ${JSON.stringify(config.invalidates)}`
        : ''
    /** Bindings handle identifier. */
    const bindingsVar = `bindings_${ident(unit.id)}`
    lines.push(`/** Resource "${unit.id}" (${unit.path}, engine: ${resEngine}). */`)
    lines.push(
      `const ${bindingsVar} = ${factoryName}({\n  resourceId: ${JSON.stringify(unit.id)},\n  client: ${clientVar},\n  operations: {\n${opEntries.join(',\n')}\n  }${invClause}\n})`
    )
    lines.push(`export const resource_${ident(unit.id)} = ${bindingsVar}.operations`)

    for (const readOp of config.reads ?? []) {
      lines.push(
        `export function useRead_${ident(unit.id)}_${ident(readOp)}(options?: { readonly enabled?: boolean }) {\n  return ${bindingsVar}.useRead(${JSON.stringify(readOp)}, options)\n}`
      )
    }
    for (const [group, ops] of Object.entries(config.queries ?? {})) {
      /** Constant key array avoiding per-render reallocation. */
      const groupConst = `QUERIES_${ident(unit.id)}_${ident(group)}`
      lines.push(`const ${groupConst} = ${JSON.stringify(ops)} as const`)
      lines.push(
        `export function useQueries_${ident(unit.id)}_${ident(group)}() {\n  return ${bindingsVar}.useReads(${groupConst})\n}`
      )
    }
    for (const op of Object.keys(config.operations)) {
      if (readSet.has(op)) continue
      lines.push(
        `export function useMutation_${ident(unit.id)}_${ident(op)}() {\n  return ${bindingsVar}.useMutate(${JSON.stringify(op)})\n}`
      )
    }
  } else {
    /** Map of built-in resource operation exports. */
    const opEntries: string[] = []
    for (const [op, fn] of Object.entries(config.operations)) {
      /** Aliased operation function. */
      const alias = `op_${ident(unit.id)}_${ident(op)}`
      imports.add(unitImportSpec(file, unit), `${fn} as ${alias}`)
      /** Reads invalidated after this command succeeds. */
      const inv = config.invalidates?.[op] ?? []
      if (inv.length > 0) {
        /** Refetch calls triggered after invalidation. */
        const refetches = inv
          .map((r) => `void read_${ident(unit.id)}_${ident(r)}.refetch()`)
          .join('; ')
        opEntries.push(
          `  ${JSON.stringify(op)}: async (args?: unknown) => { const res = await ${alias}(args as never); ${refetches}; return res }`
        )
      } else {
        opEntries.push(`  ${JSON.stringify(op)}: ${alias}`)
      }
    }
    lines.push(`/** Resource "${unit.id}" (${unit.path}). */`)
    lines.push(`export const resource_${ident(unit.id)} = {\n${opEntries.join(',\n')}\n}`)

    for (const readOp of config.reads ?? []) {
      imports.add(runtimeCore, 'ResourceRead')
      imports.add(runtimeCore, 'devExposeRead')
      /** Exported read handle name. */
      const readVar = `read_${ident(unit.id)}_${ident(readOp)}`
      lines.push(
        `export const ${readVar} = new ResourceRead(() => resource_${ident(unit.id)}[${JSON.stringify(readOp)}]())`
      )
      lines.push(`devExposeRead(${JSON.stringify(`${unit.id}.${readOp}`)}, ${readVar})`)
    }
    for (const [group, ops] of Object.entries(config.queries ?? {})) {
      /** Parallel read array for `useResources`. */
      const refs = ops.map((op) => `read_${ident(unit.id)}_${ident(op)}`).join(', ')
      lines.push(`export const queries_${ident(unit.id)}_${ident(group)} = [${refs}] as const`)
    }
  }

  for (const [streamOp, streamSpec] of Object.entries(config.streams ?? {})) {
    imports.add(runtimeCore, 'SubscriptionResource')
    /** Exported stream handle name. */
    const streamVar = `stream_${ident(unit.id)}_${ident(streamOp)}`
    lines.push(
      `export const ${streamVar} = new SubscriptionResource({ kind: ${JSON.stringify(streamSpec.kind)}, url: ${JSON.stringify(streamSpec.url)} })`
    )
  }
}

/** Emits a reusable `FormRuntime` unit (`forms/<id>.ts`). */
function emitFormUnit(
  unit: ICodegenUnit,
  config: IFormCodegenConfig,
  file: string,
  runtimeCore: string,
  imports: ImportCollector,
  lines: string[]
): void {
  imports.add(runtimeCore, 'FormRuntime')
  imports.add(runtimeCore, 'type IFormFieldConfig')
  /** Sanitized form identifier. */
  const formId = ident(unit.id)
  /** Fields expression, attaching custom sync/async validators when `config.validate` is declared. */
  let fieldsExpr = `${JSON.stringify(config.fields)} as readonly IFormFieldConfig[]`
  if (config.validate) {
    /** Aliased validator map export. */
    const valAlias = `formValidators_${formId}`
    imports.add(unitImportSpec(file, unit), `${config.validate} as ${valAlias}`)
    fieldsExpr = `(${fieldsExpr}).map((field) => { const fn = (${valAlias} as Record<string, unknown>)[field.name]; return typeof fn === 'function' ? { ...field, rules: { ...field.rules, validate: fn as never } } : field })`
  }
  /** Optional initial values seeded from backing store. */
  const initValuesProp = config.store ? `, initialValues: store_${ident(config.store)}.get()` : ''
  lines.push(`/** Form "${unit.id}" (${unit.path}). */`)
  lines.push(
    `export const form_${formId} = new FormRuntime({ fields: ${fieldsExpr}${initValuesProp} })`
  )
  if (config.store) {
    lines.push(
      `store_${ident(config.store)}.subscribe(() => { form_${formId}.setValues(store_${ident(config.store)}.get()) })`
    )
  }
}

/** Emits `query-client.ts` when TanStack Query or ahooks is active; returns `undefined` otherwise. */
export function emitQueryClient(project: ICodegenProject): string | undefined {
  /** Resource engine usage summary. */
  const summary = summarizeResourceEngines(project)
  if (!summary.hasTanstack && !summary.hasAhooks) return undefined
  if (summary.primary === 'ahooks' || (summary.hasAhooks && !summary.hasTanstack)) {
    return `${fileHeader(project)}import { createAhooksQueryClient, QueryEngineProvider } from '${ENGINE_RUNTIME_SPECIFIERS.queryAhooks}'

/** Shared AhooksQueryClient for generated ahooks resources. */
export const queryClient = createAhooksQueryClient()

export { QueryEngineProvider }
`
  }
  return `${fileHeader(project)}import { createTanstackQueryClient, QueryEngineProvider } from '${ENGINE_RUNTIME_SPECIFIERS.queryTanstack}'

/** Shared QueryClient for generated TanStack Query resources. */
export const queryClient = createTanstackQueryClient()

export { QueryEngineProvider }
`
}

/**
 * Emits `wiring.ts` with stores, derives, resources (builtin/tanstack/ahooks + WS/SSE), forms,
 * effects, dynamic contexts, and i18n.
 */
export function emitWiring(
  project: ICodegenProject,
  file: string,
  queryClientFile: string,
  runtimeCore: string,
  runtimeReact: string
): string {
  /** Collected imports for `wiring.ts`. */
  const imports = new ImportCollector()
  /** Body lines of `wiring.ts`. */
  const lines: string[] = []
  /** Collected message units for `I18nRuntime`. */
  const messageUnits: ICodegenUnit[] = []
  /** Collected form units emitted after stores so initial store reads resolve in order. */
  const formUnits: ICodegenUnit[] = []
  /** Resource engine summary across the project. */
  const resSummary = summarizeResourceEngines(project)
  /** Tracks whether engine query clients have been imported/instantiated. */
  const emittedClients = { tanstack: false, ahooks: false }

  for (const u of project.units.values()) {
    /** Unit config. */
    const c = u.config
    if (c.kind === 'store') {
      emitStoreUnit(project, u, c, file, runtimeCore, imports, lines)
    } else if (c.kind === 'derive') {
      imports.add(runtimeReact, 'useSelect')
      imports.add('react', 'useMemo')
      /** Aliased pure derive function. */
      const fnName = `compute_${ident(u.id)}`
      imports.add(unitImportSpec(file, u), `${c.compute} as ${fnName}`)
      /** Store slice reads inside the derive hook. */
      const reads = c.reads.map(
        (s) => `  const s_${ident(s)} = useSelect(store_${ident(s)}, (v) => v)`
      )
      /** Object passed to pure derive function. */
      const arg = c.reads.map((s) => `${JSON.stringify(s)}: s_${ident(s)}`).join(', ')
      /** Dependency list for `useMemo`. */
      const deps = c.reads.map((s) => `s_${ident(s)}`).join(', ')
      lines.push(`/** Derive "${u.id}" (${u.path}). */`)
      lines.push(
        `export function useDerive_${ident(u.id)}() {\n${reads.join('\n')}\n  return useMemo(() => ${fnName}({ ${arg} } as never), [${deps}])\n}`
      )
    } else if (c.kind === 'resource') {
      emitResourceUnit(
        project,
        u,
        c,
        file,
        queryClientFile,
        runtimeCore,
        imports,
        lines,
        resSummary,
        emittedClients
      )
    } else if (c.kind === 'effect') {
      /** Aliased effect handler function. */
      const fnName = `effect_${ident(u.id)}`
      imports.add(unitImportSpec(file, u), `${c.run} as ${fnName}`)
      /** Deduplicated stores injected into `ctx.stores`. */
      const storeNames = [...new Set([...c.reads, ...c.writes])]
      /** Store object literal entries. */
      const storesLit = storeNames.map((s) => `${JSON.stringify(s)}: store_${ident(s)}`).join(', ')
      /** Resource object literal entries. */
      const resLit = c.resources.map((r) => `${JSON.stringify(r)}: resource_${ident(r)}`).join(', ')
      lines.push(`/** Effect "${u.id}" (${u.path}). */`)
      lines.push(
        `export function run_${ident(u.id)}(detail?: unknown) {\n  return (${fnName} as (ctx: unknown) => unknown)({ detail, stores: { ${storesLit} }, resources: { ${resLit} } })\n}`
      )
    } else if (c.kind === 'context' && c.dynamic) {
      imports.add('react', 'createContext')
      lines.push(`/** Dynamic React Context "${u.id}" (${u.path}). */`)
      lines.push(`export const Context_${ident(u.id)} = createContext<Record<string, unknown>>({})`)
    } else if (c.kind === 'form') {
      formUnits.push(u)
    } else if (c.kind === 'messages') {
      messageUnits.push(u)
    }
  }

  for (const fu of formUnits) {
    if (fu.config.kind !== 'form') continue
    emitFormUnit(fu, fu.config, file, runtimeCore, imports, lines)
  }

  if (messageUnits.length > 0) {
    imports.add(runtimeCore, 'I18nRuntime')
    /** Default locale from the first message unit. */
    const firstLocale =
      messageUnits[0].config.kind === 'messages' ? messageUnits[0].config.defaultLocale : 'en'
    lines.push(`/** Shared reactive i18n runtime. */`)
    lines.push(`export const i18n = new I18nRuntime(${JSON.stringify(firstLocale)})`)
    for (const mu of messageUnits) {
      if (mu.config.kind !== 'messages') continue
      /** Aliased message catalog export. */
      const catAlias = `messages_${ident(mu.id)}`
      imports.add(unitImportSpec(file, mu), `${mu.config.catalogs} as ${catAlias}`)
      lines.push(`i18n.register(${JSON.stringify(mu.id)}, ${catAlias})`)
    }
  }

  return `${fileHeader(project)}${imports.print()}\n\n${lines.join('\n\n')}\n`
}
