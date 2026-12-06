/**
 * Project TypeScript declaration emitter (`@migaia/part-host`): Emits a binding `.d.ts` file
 * mapping every store's inferred state type, resource op I/O signatures, derive dependency types,
 * and `IProjectEffectContext<'id'>` with exact declared stores, resources, features, and event
 * detail types so touching undeclared units fails TypeScript typechecking.
 */
import { isSendStreamOp, isStreamOp, type IModelFieldSpec } from './define.ts'
import { parseStoreRead, unitKey, type IProject, type IUnit } from './scan.ts'

/** Renders a string union type literal (`'a' | 'b'` or `never` when empty). */
function stringUnion(values: readonly string[]): string {
  if (values.length === 0) return 'never'
  return values.map((v) => JSON.stringify(v)).join(' | ')
}

/** Converts an arbitrary unit id into a valid TypeScript identifier suffix. */
function tsIdent(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_')
}

/** Infers a TypeScript type string from a statically evaluated plain-literal value. */
function literalToTsType(value: unknown): string {
  // A null initial value stands for a value set later, so it does not fix the field's type.
  if (value === null) return 'unknown'
  if (typeof value === 'string') return 'string'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (Array.isArray(value)) {
    if (value.length === 0) return 'readonly unknown[]'
    return `readonly (${literalToTsType(value[0])})[]`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) return 'Record<string, unknown>'
    const props = entries.map(([k, v]) => `readonly ${JSON.stringify(k)}: ${literalToTsType(v)}`)
    return `{ ${props.join('; ')} }`
  }
  return 'unknown'
}

/** Converts a `defineModel` field spec to a TypeScript type expression. */
function modelFieldToTsType(spec: IModelFieldSpec): string {
  const opts = (spec as { readonly options?: readonly string[] }).options
  if (opts !== undefined && opts.length > 0) {
    return stringUnion(opts)
  }
  if (spec.type === 'number') return 'number'
  if (spec.type === 'boolean') return 'boolean'
  if (spec.type === 'array') return 'readonly unknown[]'
  if (spec.type === 'object') return 'Readonly<Record<string, unknown>>'
  return 'string'
}

/** Resolves an optional model id to its generated `IProjectModel_<id>` type name or `unknown`. */
function modelTypeRef(project: IProject, modelId: string | undefined): string {
  if (modelId === undefined) return 'unknown'
  if (project.units.has(unitKey('model', modelId))) return `IProjectModel_${tsIdent(modelId)}`
  return 'unknown'
}

/**
 * Message type of a WebSocket stream of resource `unit`: the named type imported from the resource
 * module, relative to the default `.generated/` output folder, or `unknown` when not declared.
 */
function sendTypeRef(unit: IUnit, send: string | undefined): string {
  if (send === undefined) return 'unknown'
  return `import(${JSON.stringify(`../${unit.path}`)}).${send}`
}

/**
 * Context type of effect `unit` as `IProjectEffectContext<'id'>` declares it: the detail model, the
 * stores it reads or writes, its resources and features, and the errors it may raise.
 */
function effectContextEntry(project: IProject, unit: IUnit): string {
  if (unit.config.kind !== 'effect') return ''
  /** Stores the effect reads or writes, once each. */
  const storeIds = [...new Set([...unit.config.reads, ...unit.config.writes])]
  /** Resources the effect calls, once each. */
  const resourceIds = [...new Set(unit.config.resources)]
  /** Features the effect uses, once each. */
  const featureIds = [...new Set(unit.config.features ?? [])]
  /** Store handle members of the context. */
  const storeProps = storeIds
    .map((id) => {
      const stateRef = project.units.has(unitKey('store', id))
        ? `IProjectStoreState_${tsIdent(id)}`
        : 'Record<string, unknown>'
      return `readonly ${JSON.stringify(id)}: IStoreHandle<${stateRef}>`
    })
    .join('; ')
  /** Resource members of the context. */
  const resProps = resourceIds
    .map((id) => {
      const resRef = project.units.has(unitKey('resource', id))
        ? `IProjectResourceMap[${JSON.stringify(id)}]`
        : 'Readonly<Record<string, (args?: unknown) => Promise<unknown>>>'
      return `readonly ${JSON.stringify(id)}: ${resRef}`
    })
    .join('; ')
  /** Feature members of the context. */
  const featProps = featureIds.map((id) => `readonly ${JSON.stringify(id)}: unknown`).join('; ')
  /** Type of the event detail the effect receives. */
  const detailType = modelTypeRef(project, unit.config.input)
  /** Error codes the effect may raise. */
  const raiseUnion =
    unit.config.raises !== undefined && unit.config.raises.length > 0
      ? stringUnion(unit.config.raises)
      : 'string'
  return `{ readonly detail: ${detailType}; readonly stores: { ${storeProps} }; readonly resources: { ${resProps} }; readonly features?: { ${featProps} }; readonly raise: IErrorRaiser<${raiseUnion}>; readonly signal?: AbortSignal }`
}

/** Dependency type of derive `unit`: the state of every store it reads. */
function deriveDepsEntry(project: IProject, unit: IUnit): string {
  if (unit.config.kind !== 'derive') return ''
  /** Stores the derive reads. */
  const storeNames = new Set<string>()
  for (const entry of unit.config.reads) storeNames.add(parseStoreRead(entry).store)
  /** Store state members of the dependencies. */
  const depProps = [...storeNames]
    .map((s) => {
      const stateRef = project.units.has(unitKey('store', s))
        ? `IProjectStoreState_${tsIdent(s)}`
        : 'Record<string, unknown>'
      return `readonly ${JSON.stringify(s)}: ${stateRef}`
    })
    .join('; ')
  return `{ ${depProps} }`
}

/**
 * Context type of one unit, the same text `generateProjectTypes` writes for it: an effect's context
 * or a derive's dependencies. Other kinds and unknown units have none and yield an empty string.
 */
export function unitContextType(project: IProject, kind: string, id: string): string {
  /** Unit of the kind and id. */
  const unit = project.units.get(unitKey(kind, id))
  if (unit === undefined) return ''
  if (unit.kind === 'effect') return effectContextEntry(project, unit)
  if (unit.kind === 'derive') return deriveDepsEntry(project, unit)
  return ''
}

/**
 * Generates binding TypeScript type declarations for `project`:
 *
 * - Store state types (`IProjectStoreStateMap`)
 * - Model types (`IProjectModelMap`)
 * - Resource op signatures (`IProjectResourceMap`)
 * - Typed effect contexts (`IProjectEffectContext<'id'>`)
 * - Typed derive dependency bags (`IProjectDeriveDeps<'id'>`)
 */
export function generateProjectTypes(project: IProject): string {
  /** Grouped unit lists keyed by kind in deterministic scan order. */
  const byKind = new Map<string, IUnit[]>()
  for (const unit of project.units.values()) {
    const bucket = byKind.get(unit.kind)
    if (bucket !== undefined) bucket.push(unit)
    else byKind.set(unit.kind, [unit])
  }

  const modelDecls: string[] = []
  const storeStateDecls: string[] = []
  const storeStateMapLines: string[] = []
  const resourceMapLines: string[] = []
  const exportMapLines: string[] = []
  const effectCtxLines: string[] = []
  const deriveDepsLines: string[] = []

  for (const unit of project.units.values()) {
    exportMapLines.push(
      `  readonly ${JSON.stringify(`${unit.kind}:${unit.id}`)}: ${stringUnion([...unit.exports])}`
    )
    if (unit.config.kind === 'model') {
      const fields = Object.entries(unit.config.fields).map(
        ([k, f]) =>
          `  readonly ${JSON.stringify(k)}${f.required ? '' : '?'}: ${modelFieldToTsType(f)}`
      )
      modelDecls.push(`export type IProjectModel_${tsIdent(unit.id)} = {\n${fields.join('\n')}\n}`)
    }
    if (unit.config.kind === 'store') {
      const initVal =
        unit.config.initial !== undefined ? unit.literals?.get(unit.config.initial) : undefined
      const stateType = initVal !== undefined ? literalToTsType(initVal) : 'Record<string, unknown>'
      const typeName = `IProjectStoreState_${tsIdent(unit.id)}`
      storeStateDecls.push(`export type ${typeName} = ${stateType}`)
      storeStateMapLines.push(`  readonly ${JSON.stringify(unit.id)}: ${typeName}`)
    }
    if (unit.config.kind === 'resource') {
      const opEntries: string[] = []
      for (const opName of Object.keys(unit.config.operations)) {
        if (isSendStreamOp(unit.config, opName)) {
          opEntries.push(
            `readonly ${JSON.stringify(opName)}: (message: ${sendTypeRef(unit, unit.config.streams?.[opName]?.send)}) => Promise<void>`
          )
          continue
        }
        if (isStreamOp(unit.config, opName)) continue
        const ioSpec = unit.config.io?.[opName]
        const inType = modelTypeRef(project, ioSpec?.input)
        const outType = modelTypeRef(project, ioSpec?.output)
        opEntries.push(
          `readonly ${JSON.stringify(opName)}: (args?: ${inType}) => Promise<${outType}>`
        )
      }
      resourceMapLines.push(`  readonly ${JSON.stringify(unit.id)}: { ${opEntries.join('; ')} }`)
    }
  }

  for (const unit of project.units.values()) {
    if (unit.kind === 'effect')
      effectCtxLines.push(
        `  readonly ${JSON.stringify(unit.id)}: ${effectContextEntry(project, unit)}`
      )
    if (unit.kind === 'derive')
      deriveDepsLines.push(
        `  readonly ${JSON.stringify(unit.id)}: ${deriveDepsEntry(project, unit)}`
      )
  }

  const storeIds = (byKind.get('store') ?? []).map((u) => u.id)
  const deriveIds = (byKind.get('derive') ?? []).map((u) => u.id)
  const resourceIds = (byKind.get('resource') ?? []).map((u) => u.id)
  const effectIds = (byKind.get('effect') ?? []).map((u) => u.id)
  const partIds = (byKind.get('part') ?? []).map((u) => u.id)
  const contextIds = (byKind.get('context') ?? []).map((u) => u.id)

  return [
    `// GENERATED project types for ${project.info.org}/${project.info.project}. Do not edit.`,
    `import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'`,
    '',
    `export type IProjectStoreId = ${stringUnion(storeIds)}`,
    `export type IProjectDeriveId = ${stringUnion(deriveIds)}`,
    `export type IProjectResourceId = ${stringUnion(resourceIds)}`,
    `export type IProjectEffectId = ${stringUnion(effectIds)}`,
    `export type IProjectPartId = ${stringUnion(partIds)}`,
    `export type IProjectContextId = ${stringUnion(contextIds)}`,
    '',
    ...modelDecls,
    ...(modelDecls.length > 0 ? [''] : []),
    ...storeStateDecls,
    ...(storeStateDecls.length > 0 ? [''] : []),
    'export type IProjectStoreStateMap = {',
    ...storeStateMapLines,
    '}',
    '',
    'export type IProjectResourceMap = {',
    ...resourceMapLines,
    '}',
    '',
    'export type IProjectUnitExports = {',
    ...exportMapLines,
    '}',
    '',
    'export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]',
    '',
    'export type IProjectEffectContextMap = {',
    ...effectCtxLines,
    '}',
    '',
    'export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> = IProjectEffectContextMap[Id]',
    '',
    'export type IProjectDeriveDepsMap = {',
    ...deriveDepsLines,
    '}',
    '',
    'export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]',
    ''
  ].join('\n')
}
