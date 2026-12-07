/**
 * Contract check of page `resource` steps (`RESOURCE_OP_UNKNOWN`): a step calls one operation,
 * written `<resource>.<operation>`, that the resource declares. Codegen calls that operation by
 * name, so a missing or unknown one would fail only when the user triggers the step.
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
