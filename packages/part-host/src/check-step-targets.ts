/**
 * Contract checks of what page steps call: a `resource` step calls one operation the resource
 * declares (`RESOURCE_OP_UNKNOWN`), and a `dispatch` step sends an action the store's reducer
 * accepts (`STORE_ACTION_UNKNOWN`). The runtime would otherwise fail only when the user triggers
 * the step. A `validateForm` step must list the fields it validates (`FORM_STEP_INVALID`).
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

/** Operation codegen adds to every resource with reads: it stops the reads that are running. */
const ABORT_OPERATION = 'abort'

/**
 * Problem text when an effect calls `reference` (`<resource>.<operation>`) and the resource has no
 * such operation. Beside the declared ones, a resource with reads can be told to `abort` them.
 */
export function effectOperationProblem(project: IProject, reference: string): string | undefined {
  /** Separator between resource id and operation. */
  const dot = reference.indexOf('.')
  /** Resource config, when the unit exists. */
  const config = project.units.get(unitKey('resource', reference.slice(0, dot)))?.config
  if (
    config?.kind === 'resource' &&
    (config.reads?.length ?? 0) > 0 &&
    reference.slice(dot + 1) === ABORT_OPERATION
  )
    return undefined
  return resourceStepProblem(project, reference)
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

/**
 * Problem text when a `validateForm` step lists no fields (empty, or not a list), which would
 * validate nothing and let a multi-step form advance unchecked; undefined when it names fields.
 */
export function validateFormStepProblem(fields: unknown): string | undefined {
  if (Array.isArray(fields) && fields.length > 0) return undefined
  return `[${HostErrorCode.FORM_STEP_INVALID}] ${hostErrorText.validateFormFieldsMissing()}`
}
