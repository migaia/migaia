/**
 * Ahooks plugin entry (`@migaia/part-plugin-hooks-ahooks`): registers an event-chain step emitter
 * allowing node event chains to invoke actions returned by hooks declared on the node's `hooks`
 * layer (`{ hook: '<alias>', action: '<method>', args?: unknown }`).
 */
import type { IPartPlugin, IStep } from '@migaia/part-host'

/** Layer emitter type extracted from `IPartPlugin`. */
type IAhooksLayerEmitter = NonNullable<IPartPlugin['layerEmitters']>[number]

/** Shape of an event-chain step invoking an action method exposed by a node hook. */
type IHookActionStep = {
  readonly hook: string
  readonly action: string
  readonly args?: unknown
}

/** Converts a hook alias into the emitted local identifier suffix matching `hooksLayerEmitter`. */
function identOf(id: string): string {
  return id.replace(/[^a-zA-Z0-9]/g, '_')
}

/** Type guard matching a `{ hook, action, args? }` event-chain step. */
function isHookActionStep(step: IStep): step is IStep & IHookActionStep {
  /** Record view over an arbitrary event step. */
  const rec = step as Readonly<Record<string, unknown>>
  return (
    typeof rec.hook === 'string' &&
    rec.hook.length > 0 &&
    typeof rec.action === 'string' &&
    rec.action.length > 0
  )
}

/** Serializes optional hook action arguments as a JS call argument list. */
function serializeHookArgs(args: unknown): string {
  if (args === undefined) return ''
  if (Array.isArray(args)) return args.map((item) => JSON.stringify(item)).join(', ')
  return JSON.stringify(args)
}

/** Layer emitter translating `{ hook, action, args? }` steps into direct hook method calls. */
export const ahooksActionLayerEmitter: IAhooksLayerEmitter = {
  name: 'hooks-ahooks-actions',
  emitStep(_ctx, _state, step): string | undefined {
    if (!isHookActionStep(step)) return undefined
    /** Local variable name emitted by `hooksLayerEmitter` for `step.hook`. */
    const hookVar = `hook_${identOf(step.hook)}`
    /** Serialized call arguments, if any. */
    const argList = serializeHookArgs(step.args)
    return `${hookVar}?.[${JSON.stringify(step.action)}]?.(${argList})`
  }
}

/** Plugin manifest entry discovered by `scanProject` for `@migaia/part-plugin-hooks-ahooks`. */
export const hooksAhooksPlugin: IPartPlugin = {
  name: 'hooks-ahooks',
  layerEmitters: [ahooksActionLayerEmitter]
}

export default hooksAhooksPlugin
