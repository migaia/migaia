/**
 * Conditional rendering (`when`) layer emitter (`framework/react/emitters/condition.ts`): Evaluates
 * reactive bindings before hooks settle, then emits the early `return null` guard after all hooks.
 */
import { isBinding, isItemRef, type ICondition, type IPageNode } from '@migaia/part-host'
import type { ILayerEmitter, INodeEmitState, IPageEmitCtx } from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'

/** Evaluates one operand side of a `$eq`/`$ne` condition expression. */
function emitConditionSide(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  side: unknown,
  counter: { n: number }
): string {
  if (isItemRef(side))
    return side.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(side.$item)}]`
  if (isBinding(side)) {
    const varName = `cond_${counter.n++}`
    state.lines.push(`  const ${varName} = ${bindingExpr(ctx, state, side)}`)
    return varName
  }
  return JSON.stringify(side)
}

/** Emits a JS boolean expression for a `when` condition, lifting reactive bindings to hooks first. */
export function emitCondition(
  ctx: IPageEmitCtx,
  state: INodeEmitState,
  cond: ICondition,
  counter: { n: number }
): string {
  if (isItemRef(cond)) {
    const expr = cond.$item === true ? 'item' : `(item as any)?.[${JSON.stringify(cond.$item)}]`
    return expr
  }
  if (isBinding(cond)) {
    const varName = `cond_${counter.n++}`
    state.lines.push(`  const ${varName} = ${bindingExpr(ctx, state, cond)}`)
    return varName
  }
  if ('$not' in cond) return `!(${emitCondition(ctx, state, cond.$not, counter)})`
  if ('$and' in cond) {
    const parts = cond.$and.map((c) => emitCondition(ctx, state, c, counter))
    return `(${parts.join(' && ')})`
  }
  if ('$or' in cond) {
    const parts = cond.$or.map((c) => emitCondition(ctx, state, c, counter))
    return `(${parts.join(' || ')})`
  }
  if ('$result' in cond || '$error' in cond || '$event' in cond) return 'false'
  const op = '$eq' in cond ? '===' : '!=='
  const [left, right] = '$eq' in cond ? cond.$eq : cond.$ne
  return `(${emitConditionSide(ctx, state, left, counter)} ${op} ${emitConditionSide(ctx, state, right, counter)})`
}

/** Layer emitter handling `node.when` hook lifting and post-hook conditional return. */
export const conditionLayerEmitter: ILayerEmitter = {
  name: 'condition',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    if (node.when !== undefined) {
      state.whenExpr = emitCondition(ctx, state, node.when, { n: 0 })
    }
  },
  afterHooks(_ctx: IPageEmitCtx, state: INodeEmitState): void {
    if (state.whenExpr !== undefined) {
      /** Negated guard expression avoiding redundant double negation (`!!(...)`). */
      const guard = state.whenExpr.startsWith('!(')
        ? state.whenExpr.slice(1)
        : `!(${state.whenExpr})`
      state.lines.push(`  if (${guard}) return null`)
    }
  }
}
