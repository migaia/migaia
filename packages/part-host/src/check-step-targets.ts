/**
 * Contract checks of what page steps call: a `resource` step calls one operation the resource
 * declares (`RESOURCE_OP_UNKNOWN`), and a `dispatch` step sends an action the store's reducer
 * accepts (`STORE_ACTION_UNKNOWN`). The runtime would otherwise fail only when the user triggers
 * the step.
 */
import { HostErrorCode } from './error-code.ts'
import { unitKey, type IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

/**
 * Problem text when step reference `reference` names no operation, or one resource it names does
 * not declare; undefined when the operation exists or the resource is unknown (a missing resource
 * is reported by the reference check).
 */
export function resourceStepProblem(project: IProject, reference: string): string | undefined {
  /** Separator between resource id and operation. */
  const dot = reference.indexOf('.')
  /** Resource id. */
  const resId = dot < 0 ? reference : reference.slice(0, dot)
  /** Operation name; empty when the step names none. */
  const op = dot < 0 ? '' : reference.slice(dot + 1)
  /** Resource config, when the unit exists. */
  const config = project.units.get(unitKey('resource', resId))?.config
  if (config?.kind !== 'resource') return undefined
  if (op !== '' && Object.hasOwn(config.operations, op)) return undefined
  return `[${HostErrorCode.RESOURCE_OP_UNKNOWN}] ${hostErrorText.resourceOpUnknown(resId, op, Object.keys(config.operations))}`
}

/**
 * Problem text when a `dispatch` of action `type` to `store` cannot run: the store has no reducer,
 * or it declares `actions` without `type`. Undefined when the action is accepted or the store is
 * unknown (a missing store is reported by the reference check).
 */
export function dispatchStepProblem(
  project: IProject,
  store: string,
  type: string | undefined
): string | undefined {
  /** Store config, when the unit exists. */
  const config = project.units.get(unitKey('store', store))?.config
  if (config?.kind !== 'store') return undefined
  if (config.reducer === undefined) {
    return `[${HostErrorCode.STORE_ACTION_UNKNOWN}] ${hostErrorText.storeReducerMissing(store, type)}`
  }
  /** Declared action types. */
  const declared = Object.keys(config.actions ?? {})
  if (type === undefined || type === '') {
    return `[${HostErrorCode.STORE_ACTION_UNKNOWN}] ${hostErrorText.storeActionMissing(store, declared)}`
  }
  if (config.actions === undefined || Object.hasOwn(config.actions, type)) return undefined
  return `[${HostErrorCode.STORE_ACTION_UNKNOWN}] ${hostErrorText.storeActionUnknown(store, type, declared)}`
}
