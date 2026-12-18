/**
 * `wiring.ts` emitter orchestrator (`framework/react/emitters/wiring.ts`): Orders units
 * deterministically by metadata first-reference (zero sorting) and delegates http feature setup,
 * stores, contexts, i18n, resources, derives, models, and effects to their owners.
 */
import {
  chainOf,
  isBinding,
  isI18nRef,
  ruleValues,
  childNodesOf,
  parseStoreRead,
  sectionStoresOf,
  unitKey,
  type IBinding,
  type ICondition,
  type IPageNode,
  type IProject,
  type IStep,
  type IUnit
} from '@migaia/part-host'
import {
  canonicalStoreId,
  fileHeader,
  ident,
  Imports,
  LOCALE_PERSIST_KEY,
  RUNTIME_CORE,
  RUNTIME_SHELL,
  SelectorRegistry,
  spec
} from '../layer-emitter.ts'
import { emitWiringContexts } from './context.ts'
import { emitWiringDerives } from './derive.ts'
import { emitWiringEffects } from './effects.ts'
import { emitWiringResources } from './resource.ts'
import { emitWiringStores } from './store.ts'

/**
 * Visits a unit key and its transitive store/resource dependencies in deterministic reference
 * order.
 */
function visitUnitKey(project: IProject, key: string, seen: Set<string>, result: IUnit[]): void {
  /** Normalized unit key resolving unqualified library store references. */
  const normalizedKey = key.startsWith('store:')
    ? unitKey('store', canonicalStoreId(project, key.slice(6)))
    : key
  if (seen.has(normalizedKey)) return
  const u = project.units.get(normalizedKey)
  if (u === undefined) return
  seen.add(normalizedKey)
  if (u.config.kind === 'derive') {
    for (const entry of u.config.reads)
      visitUnitKey(project, unitKey('store', parseStoreRead(entry).store), seen, result)
  } else if (u.config.kind === 'effect') {
    for (const s of u.config.reads) visitUnitKey(project, unitKey('store', s), seen, result)
    for (const s of u.config.writes) visitUnitKey(project, unitKey('store', s), seen, result)
    for (const r of u.config.resources) visitUnitKey(project, unitKey('resource', r), seen, result)
  } else if (u.config.kind === 'context') {
    for (const src of Object.values(u.config.fields))
      visitUnitKey(project, unitKey('store', src.store), seen, result)
  }
  result.push(u)
}

/** Records the unit key referenced by one binding. */
function collectBindingUnitKeys(
  project: IProject,
  binding: IBinding,
  seen: Set<string>,
  result: IUnit[]
): void {
  if ('store' in binding) visitUnitKey(project, unitKey('store', binding.store), seen, result)
  else if ('derive' in binding)
    visitUnitKey(project, unitKey('derive', binding.derive), seen, result)
  else if ('resource' in binding)
    visitUnitKey(project, unitKey('resource', binding.resource.split('.')[0]), seen, result)
  else if ('context' in binding)
    visitUnitKey(project, unitKey('context', binding.context), seen, result)
  else if ('rules' in binding) visitUnitKey(project, unitKey('rules', binding.rules), seen, result)
  else if ('$t' in binding) {
    const ns = binding.$t.includes(':') ? binding.$t.split(':')[0] : 'common'
    visitUnitKey(project, unitKey('messages', ns), seen, result)
  }
}

/** Records unit keys referenced inside a `when` condition. */
function collectConditionUnitKeys(
  project: IProject,
  cond: ICondition,
  seen: Set<string>,
  result: IUnit[]
): void {
  if (isBinding(cond)) {
    collectBindingUnitKeys(project, cond, seen, result)
    return
  }
  if ('$result' in cond || '$error' in cond || '$event' in cond) return
  if ('$not' in cond) collectConditionUnitKeys(project, cond.$not, seen, result)
  else if ('$and' in cond)
    for (const c of cond.$and) collectConditionUnitKeys(project, c, seen, result)
  else if ('$or' in cond)
    for (const c of cond.$or) collectConditionUnitKeys(project, c, seen, result)
  else if ('$eq' in cond || '$ne' in cond) {
    const pair = '$eq' in cond ? cond.$eq : cond.$ne
    for (const side of pair)
      if (isBinding(side)) collectBindingUnitKeys(project, side, seen, result)
  }
}

/**
 * Recursively collects unit keys referenced by event-chain steps (including nested control-flow
 * branches).
 */
function collectStepUnitKeys(
  project: IProject,
  steps: readonly IStep[],
  seen: Set<string>,
  result: IUnit[]
): void {
  for (const step of steps) {
    if (step.when !== undefined) collectConditionUnitKeys(project, step.when, seen, result)
    if ('effect' in step) visitUnitKey(project, unitKey('effect', step.effect), seen, result)
    else if ('set' in step) visitUnitKey(project, unitKey('store', step.set.store), seen, result)
    else if ('patch' in step)
      visitUnitKey(project, unitKey('store', step.patch.store), seen, result)
    else if ('dispatch' in step)
      visitUnitKey(project, unitKey('store', step.dispatch.store), seen, result)
    else if ('resource' in step)
      visitUnitKey(project, unitKey('resource', step.resource.split('.')[0]), seen, result)
    else if ('download' in step) {
      if (step.download.resource !== undefined) {
        visitUnitKey(
          project,
          unitKey('resource', step.download.resource.split('.')[0]),
          seen,
          result
        )
      }
      if (step.download.onProgressStore !== undefined) {
        visitUnitKey(project, unitKey('store', step.download.onProgressStore.store), seen, result)
      }
    } else if ('all' in step) {
      collectStepUnitKeys(project, step.all, seen, result)
    } else if ('transaction' in step) {
      for (const s of step.transaction.stores)
        visitUnitKey(project, unitKey('store', s), seen, result)
      collectStepUnitKeys(project, step.transaction.steps, seen, result)
    }
    if (step.into !== undefined)
      visitUnitKey(project, unitKey('store', step.into.store), seen, result)
    if (step.else !== undefined) collectStepUnitKeys(project, step.else, seen, result)
    if (step.then !== undefined) collectStepUnitKeys(project, step.then, seen, result)
    if (step.catch !== undefined) {
      for (const clause of step.catch) collectStepUnitKeys(project, clause.steps, seen, result)
    }
  }
}

/** Walks nested arrays/objects in `value` to register any referenced `messages:<ns>` units. */
function collectNestedI18nUnitKeys(
  project: IProject,
  value: unknown,
  seen: Set<string>,
  result: IUnit[]
): void {
  if (isI18nRef(value)) {
    const ns = value.$t.includes(':') ? value.$t.split(':')[0] : 'common'
    visitUnitKey(project, unitKey('messages', ns), seen, result)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNestedI18nUnitKeys(project, item, seen, result)
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value as Readonly<Record<string, unknown>>)) {
      collectNestedI18nUnitKeys(project, entry, seen, result)
    }
  }
}

/** Walks a page node tree to record referenced unit keys in deterministic metadata order. */
function collectNodeUnitKeys(
  project: IProject,
  node: IPageNode,
  seen: Set<string>,
  result: IUnit[]
): void {
  for (const s of sectionStoresOf(node)) visitUnitKey(project, unitKey('store', s), seen, result)
  if (node.form !== undefined)
    visitUnitKey(project, unitKey('model', node.form.model), seen, result)
  if (node.context !== undefined)
    visitUnitKey(project, unitKey('context', node.context), seen, result)
  for (const h of node.hooks ?? []) {
    visitUnitKey(project, unitKey('hook', h.use), seen, result)
    if (h.enabled !== undefined && isBinding(h.enabled))
      collectBindingUnitKeys(project, h.enabled, seen, result)
  }
  if (node.when !== undefined) collectConditionUnitKeys(project, node.when, seen, result)
  if (node.boundary !== undefined) {
    collectNestedI18nUnitKeys(project, node.boundary, seen, result)
  }
  if (node.boundary?.resetOn !== undefined) {
    for (const entry of node.boundary.resetOn) {
      if (isBinding(entry)) {
        collectBindingUnitKeys(project, entry, seen, result)
      } else if (typeof entry === 'string' && entry.includes('.')) {
        const { store } = parseStoreRead(entry)
        if (project.units.has(unitKey('store', store)))
          visitUnitKey(project, unitKey('store', store), seen, result)
      }
    }
  }
  if (node.template !== undefined) collectBindingUnitKeys(project, node.template.rows, seen, result)
  for (const binding of Object.values(node.bind ?? {}))
    collectBindingUnitKeys(project, binding, seen, result)
  for (const value of Object.values(node.aria ?? {}))
    if (isBinding(value)) collectBindingUnitKeys(project, value, seen, result)
  for (const value of Object.values(node.data ?? {}))
    if (isBinding(value)) collectBindingUnitKeys(project, value, seen, result)
  for (const value of Object.values(node.props ?? {})) {
    collectNestedI18nUnitKeys(project, value, seen, result)
  }
  for (const wiring of Object.values(node.on ?? {})) {
    const chain = chainOf(wiring)
    if (chain.enabled !== undefined && isBinding(chain.enabled))
      collectBindingUnitKeys(project, chain.enabled, seen, result)
    collectStepUnitKeys(project, chain.steps, seen, result)
  }
  if (node.behavior?.open !== undefined && isBinding(node.behavior.open)) {
    collectBindingUnitKeys(project, node.behavior.open, seen, result)
  }
  if (node.behavior?.onDismiss !== undefined) {
    collectStepUnitKeys(project, chainOf(node.behavior.onDismiss).steps, seen, result)
  }
  for (const child of childNodesOf(node)) collectNodeUnitKeys(project, child, seen, result)
}

/**
 * Collects units in deterministic first-referenced order by walking pages, then remaining project
 * units.
 */
export function orderedUnits(project: IProject): readonly IUnit[] {
  const result: IUnit[] = []
  const seen = new Set<string>()
  for (const page of project.pages) {
    if (page.onMount !== undefined)
      visitUnitKey(project, unitKey('effect', page.onMount), seen, result)
    if (page.loader !== undefined && page.loader.includes('.')) {
      visitUnitKey(
        project,
        unitKey('resource', page.loader.slice(0, page.loader.indexOf('.'))),
        seen,
        result
      )
    }
    if (page.action !== undefined)
      visitUnitKey(project, unitKey('effect', page.action), seen, result)
    if (page.guard !== undefined) visitUnitKey(project, unitKey('effect', page.guard), seen, result)
    if (page.leaveGuard !== undefined) {
      if (project.units.has(unitKey('effect', page.leaveGuard))) {
        visitUnitKey(project, unitKey('effect', page.leaveGuard), seen, result)
      } else if (page.leaveGuard.includes('.')) {
        visitUnitKey(project, unitKey('store', parseStoreRead(page.leaveGuard).store), seen, result)
      }
    }
    collectNodeUnitKeys(project, page.root, seen, result)
  }
  for (const [key, u] of project.units) {
    if (!seen.has(key)) {
      seen.add(key)
      result.push(u)
    }
  }
  return result
}

/** Ids of the rules units bound anywhere in the pages, layouts and fragments, in O(tree). */
function boundRules(project: IProject): ReadonlySet<string> {
  const ids = new Set<string>()
  /** Values still to visit. */
  const open: unknown[] = project.pages.map((page) => page.root)
  for (const fragment of project.fragments.values()) open.push(fragment.definition.root)
  while (open.length > 0) {
    const value = open.pop()
    if (typeof value !== 'object' || value === null) continue
    if ('rules' in value && typeof value.rules === 'string') ids.add(value.rules)
    for (const child of Object.values(value)) open.push(child)
  }
  return ids
}

/**
 * Emits `FormRuntime` factory bindings and `modelOptions_*` for `models/<id>.ts` units into
 * `wiring.ts`.
 */
function emitWiringModels(
  project: IProject,
  models: readonly IUnit[],
  file: string,
  imports: Imports,
  body: string[]
): void {
  if (models.length === 0) return
  const coreRuntime = spec(file, RUNTIME_CORE)
  imports.add(coreRuntime, 'FormRuntime')
  body.push('', '// models')
  for (const u of models) {
    if (u.config.kind !== 'model') continue
    const mid = ident(u.id)
    const fvEntries: string[] = []
    const fmtEntries: string[] = []
    const parseEntries: string[] = []
    for (const [fieldName, fieldSpec] of Object.entries(u.config.fields)) {
      if (fieldSpec.validator !== undefined) {
        const alias = `validateField_${mid}_${ident(fieldName)}`
        imports.add(spec(file, u.file), `${fieldSpec.validator} as ${alias}`)
        fvEntries.push(`${JSON.stringify(fieldName)}: ${alias}`)
      }
      if (fieldSpec.format !== undefined) {
        const alias = `formatField_${mid}_${ident(fieldName)}`
        imports.add(spec(file, u.file), `${fieldSpec.format} as ${alias}`)
        fmtEntries.push(`${JSON.stringify(fieldName)}: ${alias}`)
      }
      if (fieldSpec.parse !== undefined) {
        const alias = `parseField_${mid}_${ident(fieldName)}`
        imports.add(spec(file, u.file), `${fieldSpec.parse} as ${alias}`)
        parseEntries.push(`${JSON.stringify(fieldName)}: ${alias}`)
      }
    }
    const optParts: string[] = []
    if (fvEntries.length > 0) optParts.push(`fieldValidators: { ${fvEntries.join(', ')} }`)
    if (fmtEntries.length > 0) optParts.push(`fieldFormatters: { ${fmtEntries.join(', ')} }`)
    if (parseEntries.length > 0) optParts.push(`fieldParsers: { ${parseEntries.join(', ')} }`)
    if (u.config.validate !== undefined) {
      const alias = `validateForm_${mid}`
      imports.add(spec(file, u.file), `${u.config.validate} as ${alias}`)
      optParts.push(`formValidator: ${alias}`)
    }
    if (u.config.schema !== undefined) {
      const alias = `schemaModel_${mid}`
      imports.add(spec(file, u.file), `${u.config.schema} as ${alias}`)
      optParts.push(`schema: ${alias}`)
    }
    if (u.config.dependencies !== undefined) {
      optParts.push(`dependencies: ${JSON.stringify(u.config.dependencies)}`)
    }
    body.push(
      `export const model_${mid} = ${JSON.stringify(u.config)} as const`,
      `export const modelOptions_${mid} = { ${optParts.join(', ')} } as const`,
      `export function createForm_${mid}<T extends Readonly<Record<string, unknown>> = Record<string, unknown>>(options?: Record<string, unknown>): FormRuntime<T> {`,
      `  return new FormRuntime<T>(${JSON.stringify(u.id)}, model_${mid}, { ...modelOptions_${mid}, ...options } as any)`,
      '}'
    )
    for (const formEmitter of project.pluginRegistry.formEmitters.values()) {
      formEmitter.emitWiring?.({ project, unit: u, config: u.config, mid, file, imports, body })
    }
  }
}

/**
 * Emits application error raisers (`raise_<id>`) and the merged `raiseAppError` helper into
 * `wiring.ts`.
 */
function emitWiringErrors(
  errorUnits: readonly IUnit[],
  hasEffects: boolean,
  file: string,
  imports: Imports,
  body: string[]
): void {
  if (errorUnits.length === 0 && !hasEffects) return
  /** Core runtime import specifier. */
  const coreRuntime = spec(file, RUNTIME_CORE)
  /** Catalog entries merged into `raiseAppError` for `ctx.raise(...)`. */
  const mergedEntries: string[] = []
  if (errorUnits.length > 0) {
    imports.add(coreRuntime, 'createErrorRaiser')
    body.push('', '// application error codes ')
    for (const u of errorUnits) {
      if (u.config.kind !== 'errors') continue
      const eid = ident(u.id)
      const sourceLit = JSON.stringify(u.config.source)
      const codesLit = JSON.stringify(u.config.codes)
      body.push(`export const raise_${eid} = createErrorRaiser(${sourceLit}, ${codesLit} as const)`)
      mergedEntries.push(`{ source: ${sourceLit}, codes: ${codesLit} }`)
    }
  }
  if (hasEffects) {
    imports.add(coreRuntime, 'createMergedErrorRaiser')
    body.push(`const raiseAppError = createMergedErrorRaiser([${mergedEntries.join(', ')}])`)
  }
}

/**
 * Emits `wiring.ts`: pluggable http feature init, stores, contexts, i18n, resources, derives,
 * models, errors, and effects. When `dev` is true, emits Vite `import.meta.hot` locale preservation
 * for `i18n` so hot updates keep the active preview locale.
 */
export function emitWiring(project: IProject, file: string, dev = false): string {
  const imports = new Imports()
  const selectors = new SelectorRegistry()
  const body: string[] = []
  const units = orderedUnits(project)

  const httpName = project.config.http
  if (httpName !== undefined && httpName !== 'fetch') {
    const httpPlugin = project.pluginRegistry.httpFeatures.get(httpName)
    if (httpPlugin !== undefined) {
      imports.add(spec(file, RUNTIME_CORE), 'setHttpFeature')
      imports.add(
        spec(file, httpPlugin.modulePath),
        `${httpPlugin.exportName} as activeHttpFeature`
      )
      body.push('// http feature', 'setHttpFeature(activeHttpFeature)', '')
    }
  }

  emitWiringStores(
    project,
    units.filter((u) => u.config.kind === 'store'),
    file,
    imports,
    body
  )
  emitWiringContexts(
    project,
    units.filter((u) => u.config.kind === 'context'),
    file,
    imports,
    selectors,
    body
  )

  /** Rules some node binds; a part reads the rules it follows by default on its own. */
  const bound = boundRules(project)
  for (const unit of units)
    if (unit.config.kind === 'rules' && bound.has(unit.id))
      body.push(
        `export const rules_${ident(unit.id)} = ${JSON.stringify(ruleValues(unit.config))} as const`
      )

  /** Message catalog units in deterministic order. */
  const messages = units.filter((u) => u.config.kind === 'messages')
  if (messages.length > 0) {
    imports.add(spec(file, RUNTIME_SHELL), 'I18nRuntime')
    const defaultLocale =
      messages[0].config.kind === 'messages' ? messages[0].config.defaultLocale : 'en'
    const entries: string[] = []
    /** Message module specifiers and export names for dev-mode zero-reload HMR acceptance. */
    const hmrSpecs: {
      readonly id: string
      readonly specifier: string
      readonly exportName: string
    }[] = []
    for (const m of messages) {
      if (m.config.kind !== 'messages') continue
      const msgSpec = spec(file, m.file)
      imports.add(msgSpec, `${m.config.catalogs} as messages_${ident(m.id)}`)
      entries.push(`${JSON.stringify(m.id)}: messages_${ident(m.id)}`)
      hmrSpecs.push({ id: m.id, specifier: msgSpec, exportName: m.config.catalogs })
    }
    body.push(
      '',
      '// i18n',
      `export const i18n = new I18nRuntime(${JSON.stringify(defaultLocale)}, { ${entries.join(', ')} }, { persistKey: ${JSON.stringify(LOCALE_PERSIST_KEY)} })`
    )
    if (dev) {
      body.push(
        'const __hmrHot = (import.meta as unknown as { readonly hot?: { readonly data?: Record<string, unknown>; dispose(cb: (data: Record<string, unknown>) => void): void } }).hot',
        'if (__hmrHot !== undefined) {',
        '  const __savedLocale = __hmrHot.data?.__partomI18nLocale',
        "  if (typeof __savedLocale === 'string' && __savedLocale.length > 0) i18n.setLocale(__savedLocale)",
        '  __hmrHot.dispose((data) => { data.__partomI18nLocale = i18n.getLocale() })',
        '}'
      )
      if (hmrSpecs.length > 0) {
        body.push(
          '// @ts-ignore Vite injects import.meta.hot in dev; literal syntax registers HMR boundaries.',
          'if (import.meta.hot) {'
        )
        for (const item of hmrSpecs) {
          body.push(
            '  // @ts-ignore Vite HMR dependency accept callback.',
            `  import.meta.hot.accept(${JSON.stringify(item.specifier)}, (mod: Record<string, unknown> | undefined) => {`,
            `    const next = mod?.[${JSON.stringify(item.exportName)}]`,
            "    if (next !== null && typeof next === 'object') {",
            `      i18n.replaceNamespaceCatalog(${JSON.stringify(item.id)}, next as Record<string, Record<string, string>>)`,
            '    }',
            '  })'
          )
        }
        body.push('}')
      }
    }
  }

  emitWiringResources(
    project,
    units.filter((u) => u.config.kind === 'resource'),
    file,
    imports,
    body
  )
  emitWiringDerives(
    project,
    units.filter((u) => u.config.kind === 'derive'),
    file,
    imports,
    selectors,
    body
  )
  emitWiringModels(
    project,
    units.filter((u) => u.config.kind === 'model'),
    file,
    imports,
    body
  )
  /** Effect units in deterministic reference order. */
  const effectUnits = units.filter((u) => u.config.kind === 'effect')
  emitWiringErrors(
    units.filter((u) => u.config.kind === 'errors'),
    effectUnits.length > 0,
    file,
    imports,
    body
  )
  emitWiringEffects(project, effectUnits, file, imports, body)

  const importBlock = imports.print()
  return `${fileHeader(project)}${importBlock ? `${importBlock}\n\n` : '\n'}${body.join('\n')}\n`
}
