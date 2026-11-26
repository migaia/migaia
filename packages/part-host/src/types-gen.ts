/**
 * Project TypeScript declaration emitter (`@migaia/part-host`): Emits a `.d.ts` file mapping each
 * scanned unit kind to its valid ids and exported material names so misnamed references fail
 * TypeScript typechecking.
 */
import type { IProject, IUnit } from './scan.ts'

/** Renders a string union type literal (`'a' | 'b'` or `never` when empty). */
function stringUnion(values: readonly string[]): string {
  if (values.length === 0) return 'never'
  return values.map((v) => JSON.stringify(v)).join(' | ')
}

/** Formats one unit's exported symbol names as a TypeScript string union. */
function unitExportsUnion(unit: IUnit): string {
  return stringUnion([...unit.exports])
}

/**
 * Generates TypeScript type declarations describing every scanned unit id, exported material name,
 * and typed effect context for `project`.
 */
export function generateProjectTypes(project: IProject): string {
  /** Grouped unit lists keyed by kind in deterministic scan order. */
  const byKind = new Map<string, IUnit[]>()
  for (const unit of project.units.values()) {
    /** Bucket for this unit kind. */
    const bucket = byKind.get(unit.kind)
    if (bucket !== undefined) bucket.push(unit)
    else byKind.set(unit.kind, [unit])
  }

  /** Exported map entries for `IProjectUnitExports`. */
  const exportMapLines: string[] = []
  /** Typed `IProjectEffectContextMap` entries keyed by effect id. */
  const effectCtxLines: string[] = []
  for (const unit of project.units.values()) {
    exportMapLines.push(
      `  readonly ${JSON.stringify(`${unit.kind}:${unit.id}`)}: ${unitExportsUnion(unit)}`
    )
    if (unit.config.kind === 'effect') {
      /** Declared store ids readable or writable by this effect. */
      const storeIds = [...new Set([...unit.config.reads, ...unit.config.writes])]
      /** Declared resource ids callable by this effect. */
      const resourceIds = [...new Set(unit.config.resources)]
      /** Declared feature ids available to this effect. */
      const featureIds = [...new Set(unit.config.features ?? [])]
      /** Store property declarations for this effect context. */
      const storeProps = storeIds.map((id) => `readonly ${JSON.stringify(id)}: unknown`).join('; ')
      /** Resource property declarations for this effect context. */
      const resProps = resourceIds.map((id) => `readonly ${JSON.stringify(id)}: unknown`).join('; ')
      /** Feature property declarations for this effect context. */
      const featProps = featureIds.map((id) => `readonly ${JSON.stringify(id)}: unknown`).join('; ')
      effectCtxLines.push(
        `  readonly ${JSON.stringify(unit.id)}: { readonly stores: { ${storeProps} }; readonly resources: { ${resProps} }; readonly features: { ${featProps} } }`
      )
    }
  }

  /** Store unit ids in scan order. */
  const storeIds = (byKind.get('store') ?? []).map((u) => u.id)
  /** Derive unit ids in scan order. */
  const deriveIds = (byKind.get('derive') ?? []).map((u) => u.id)
  /** Resource unit ids in scan order. */
  const resourceIds = (byKind.get('resource') ?? []).map((u) => u.id)
  /** Effect unit ids in scan order. */
  const effectIds = (byKind.get('effect') ?? []).map((u) => u.id)
  /** Part unit ids in scan order. */
  const partIds = (byKind.get('part') ?? []).map((u) => u.id)
  /** Context unit ids in scan order. */
  const contextIds = (byKind.get('context') ?? []).map((u) => u.id)

  return [
    `// GENERATED project types for ${project.info.org}/${project.info.project}. Do not edit.`,
    `export type IProjectStoreId = ${stringUnion(storeIds)}`,
    `export type IProjectDeriveId = ${stringUnion(deriveIds)}`,
    `export type IProjectResourceId = ${stringUnion(resourceIds)}`,
    `export type IProjectEffectId = ${stringUnion(effectIds)}`,
    `export type IProjectPartId = ${stringUnion(partIds)}`,
    `export type IProjectContextId = ${stringUnion(contextIds)}`,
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
    ''
  ].join('\n')
}
