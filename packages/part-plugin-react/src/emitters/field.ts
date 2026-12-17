/**
 * Field layer emitter (`framework/react/emitters/field.ts`):
 *
 * - `node.field: '<name>'` binds the node's part to one model field of the nearest ancestor
 *   `node.form`: value + change handler, `id`, `name`, `data-field`, `aria-invalid`,
 *   `aria-describedby`, `aria-required`. A field node hidden by `when` unmounts, and the engine
 *   drops that field from validation and submitted values (branch unregister).
 * - `{ submitForm: true }` steps validate and submit the nearest form, yielding `{ ok, values }` / `{
 *   ok: false, errorCount }` for `then` + `when: { $result: 'ok' }`.
 * - `{ validateForm: [...] }` steps validate only the listed fields of the nearest form, yielding `{
 *   ok: true }` / `{ ok: false, errorCount }` the same way (`setField` needs step values and is
 *   emitted with the other value steps in `events-control.ts`).
 */
import type { IPageNode, IStep, IUnit } from '@migaia/part-host'
import type {
  ILayerEmitter,
  INodeEmitState,
  IPageEmitCtx,
  IStepEmission
} from '../layer-emitter.ts'
import { emitSubmitExpr, emitValidateExpr, ensureFieldVar } from './form-scope-emit.ts'

/** How a part receives a field value: as text, as a typed value, or as a checked flag. */
type IFieldValueMode = 'text' | 'value' | 'checked'

/** Reads the declared type name of one part prop (`'string'` or `{ type: 'string', ... }`). */
function propTypeOf(part: IUnit, prop: string): string | undefined {
  if (part.config.kind !== 'part') return undefined
  /** Declared prop descriptor on the part config. */
  const desc = (part.config.props as Readonly<Record<string, unknown>> | undefined)?.[prop]
  if (typeof desc === 'string') return desc
  if (desc !== null && typeof desc === 'object' && 'type' in desc)
    return String((desc as { readonly type: unknown }).type)
  return undefined
}

/** Chooses the value mode from the part's declared props. */
function valueModeOf(part: IUnit): IFieldValueMode {
  /** Declared type of the part's `value` prop. */
  const valueType = propTypeOf(part, 'value')
  if (valueType === 'string') return 'text'
  if (valueType === undefined && propTypeOf(part, 'checked') !== undefined) return 'checked'
  return 'value'
}

/** True when the part declares `event` in its `events` list. */
function partEmits(part: IUnit, event: string): boolean {
  return part.config.kind === 'part' && (part.config.events ?? []).includes(event)
}

/** Layer emitter for `node.field` and the `submitForm` / `validateForm` steps. */
export const fieldLayerEmitter: ILayerEmitter = {
  name: 'field',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode, part: IUnit): void {
    if (node.field === undefined) return
    /** Handle variable for the bound field. */
    const fld = ensureFieldVar(ctx, state, node.field)
    /** How the part receives the value. */
    const mode = valueModeOf(part)
    if (mode === 'text') state.props.push(`value={${fld}.displayValue}`)
    else if (mode === 'checked') state.props.push(`checked={Boolean(${fld}.value)}`)
    else state.props.push(`value={${fld}.value as any}`)
    if (node.on?.change === undefined && partEmits(part, 'change')) {
      state.props.push(
        `onChange={${mode === 'text' ? `${fld}.onInputChange` : `${fld}.onValueChange`}}`
      )
    }
    if (partEmits(part, 'blur')) state.props.push(`onBlur={${fld}.onBlur}`)
    state.extraAttrs.set('id', { $field: node.field, select: 'controlId' })
    state.extraAttrs.set('name', node.field)
    state.extraAttrs.set('data-field', node.field)
    state.extraAttrs.set('aria-invalid', { $field: node.field, select: 'ariaInvalid' })
    state.extraAttrs.set('aria-describedby', { $field: node.field, select: 'ariaDescribedBy' })
    state.extraAttrs.set('aria-required', { $field: node.field, select: 'ariaRequired' })
  },
  emitStep(ctx: IPageEmitCtx, state: INodeEmitState, step: IStep): IStepEmission | undefined {
    if ('submitForm' in step)
      return { expr: emitSubmitExpr(ctx, state), awaited: true, producesValue: true }
    if ('validateForm' in step) {
      return {
        expr: emitValidateExpr(ctx, state, step.validateForm),
        awaited: true,
        producesValue: true
      }
    }
    return undefined
  }
}
