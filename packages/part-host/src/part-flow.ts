/**
 * Flow framework and Feature providers. A flow (`flows/<id>.ts`) names its steps, the step it
 * starts at, each step's transitions (conditions are derive ids) and the Features each step needs.
 * Plugins provide Features by name (`IPartPlugin.features`). A flow is enabled when every Feature
 * its steps need is provided; that is a state (`flowStatus`), never a finding. The contract check
 * reports malformed flows (`FLOW_INVALID`) and effects declaring a Feature nobody provides
 * (`FEATURE_NOT_PROVIDED`, warning).
 */
import type { IFinding } from './check.ts'
import type { IFlowConfig, IFlowStep } from './define.ts'
import { HostErrorCode } from './error-code.ts'
import type { IEdge } from './graph-types.ts'
import { isValidUnitId } from './scan-plugins.ts'
import { unitKey, type IProject, type IUnit } from './scan-types.ts'
import { flowRuleText, hostErrorText } from './text.ts'

/** One Feature a flow step needs that no plugin provides. */
export type IFlowMissingFeature = {
  readonly step: string
  readonly feature: string
}

/** Whether a flow is enabled, and the step and Feature pairs that keep it disabled. */
export type IFlowStatus = {
  readonly enabled: boolean
  readonly missing: readonly IFlowMissingFeature[]
}

/** True when `value` is a non-null object that is not an array. */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Problem of a step's `features`, or undefined when they are distinct strings. */
function featuresProblem(name: string, features: unknown): string | undefined {
  if (features === undefined) return undefined
  if (!Array.isArray(features)) return flowRuleText.features(name, features)
  /** Features seen in this step. */
  const seen = new Set<string>()
  for (const feature of features as unknown[]) {
    if (typeof feature !== 'string' || seen.has(feature))
      return flowRuleText.features(name, feature)
    seen.add(feature)
  }
  return undefined
}

/** Problem of a step's transitions, or undefined when every target and condition resolves. */
function nextProblem(
  project: IProject,
  name: string,
  next: unknown,
  steps: Readonly<Record<string, unknown>>
): string | undefined {
  if (next === undefined) return undefined
  if (!Array.isArray(next)) return flowRuleText.next(name)
  for (const transition of next as unknown[]) {
    if (!isRecord(transition)) return flowRuleText.next(name)
    if (typeof transition.to !== 'string' || !Object.hasOwn(steps, transition.to))
      return flowRuleText.target(name, transition.to)
    if (
      transition.when !== undefined &&
      (typeof transition.when !== 'string' ||
        !project.units.has(unitKey('derive', transition.when)))
    )
      return flowRuleText.when(name, transition.when)
  }
  return undefined
}

/** Problem of one step, or undefined when it is valid. */
function stepProblem(
  project: IProject,
  name: string,
  step: unknown,
  steps: Readonly<Record<string, unknown>>
): string | undefined {
  if (!isValidUnitId(name)) return flowRuleText.stepName(name)
  if (!isRecord(step)) return flowRuleText.step(name)
  return featuresProblem(name, step.features) ?? nextProblem(project, name, step.next, steps)
}

/** First problem of `config`, or undefined when the flow is well formed. */
export function flowProblem(project: IProject, config: IFlowConfig): string | undefined {
  /** Declared steps. */
  const steps: unknown = config.steps
  if (!isRecord(steps) || Object.keys(steps).length === 0) return flowRuleText.steps
  for (const [name, step] of Object.entries(steps)) {
    /** Problem of the step. */
    const problem = stepProblem(project, name, step, steps)
    if (problem !== undefined) return problem
  }
  if (typeof config.start !== 'string' || !Object.hasOwn(steps, config.start))
    return flowRuleText.start(config.start)
  return undefined
}

/** Reports every malformed flow once as `FLOW_INVALID` on its file. */
export function checkFlows(project: IProject, findings: IFinding[]): void {
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'flow') continue
    /** First problem of the flow. */
    const problem = flowProblem(project, unit.config)
    if (problem === undefined) continue
    findings.push({
      level: 'error',
      path: unit.path,
      code: HostErrorCode.FLOW_INVALID,
      address: unitKey('flow', unit.id),
      message: `[${HostErrorCode.FLOW_INVALID}] ${hostErrorText.flowInvalid(unit.id, problem)}`
    })
  }
}

/** Reports, as warnings, every Feature an effect declares that no plugin provides. */
export function checkFeatureProviders(project: IProject, findings: IFinding[]): void {
  /** Provided Features by name. */
  const provided = project.pluginRegistry.features
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'effect') continue
    for (const feature of unit.config.features ?? []) {
      if (provided.has(feature)) continue
      findings.push({
        level: 'warning',
        path: unit.path,
        code: HostErrorCode.FEATURE_NOT_PROVIDED,
        address: unitKey('effect', unit.id),
        message: `[${HostErrorCode.FEATURE_NOT_PROVIDED}] ${hostErrorText.featureNotProvided(unit.id, feature)}`
      })
    }
  }
}

/** Features of `step` when they are a list of strings; anything else counts as none. */
function stepFeatures(step: IFlowStep | undefined): readonly string[] {
  return isRecord(step) && Array.isArray(step.features) ? step.features : []
}

/**
 * Status of flow `unit`: the step and Feature pairs no plugin provides, in step then Feature
 * declaration order (each pair once), and whether there are none.
 */
export function flowStatus(project: IProject, unit: IUnit): IFlowStatus {
  /** Missing step and Feature pairs. */
  const missing: IFlowMissingFeature[] = []
  if (unit.config.kind !== 'flow' || !isRecord(unit.config.steps)) return { enabled: true, missing }
  /** Provided Features by name. */
  const provided = project.pluginRegistry.features
  for (const [step, config] of Object.entries(unit.config.steps)) {
    /** Features already listed for this step. */
    const listed = new Set<string>()
    for (const feature of stepFeatures(config)) {
      if (typeof feature !== 'string' || provided.has(feature) || listed.has(feature)) continue
      listed.add(feature)
      missing.push({ step, feature })
    }
  }
  return { enabled: missing.length === 0, missing }
}

/** Adds a `reads` edge from flow `unit` to each transition's derive that exists. */
export function addFlowEdges(project: IProject, unit: IUnit, edges: IEdge[]): void {
  if (unit.config.kind !== 'flow' || !isRecord(unit.config.steps)) return
  /** Graph key of the flow. */
  const from = unitKey('flow', unit.id)
  for (const [step, config] of Object.entries(unit.config.steps)) {
    if (!isRecord(config) || !Array.isArray(config.next)) continue
    for (const transition of config.next) {
      if (!isRecord(transition) || typeof transition.when !== 'string') continue
      /** Graph key of the derive. */
      const to = unitKey('derive', transition.when)
      if (project.units.has(to))
        edges.push({ from, to, type: 'reads', label: `${step}→${String(transition.to)}` })
    }
  }
}

/** Status fields of flow `unit`'s graph node. */
export function flowNodeFields(
  project: IProject,
  unit: IUnit
): { readonly flowEnabled: boolean; readonly flowMissing: readonly IFlowMissingFeature[] } {
  /** Status of the flow. */
  const status = flowStatus(project, unit)
  return { flowEnabled: status.enabled, flowMissing: status.missing }
}
