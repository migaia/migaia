/**
 * Node `state` metadata and the action vocabulary of part state: a node may name a `defineReducer`
 * id and initial fields; `part.dispatch@1` sends actions to it. Runtime-neutral.
 */
import type { IArgValue } from './binding.ts'
import type { IPartNode } from './types.ts'

/**
 * Reserved action type of the built-in path-assignment reducer: `{ path, value }`. Every backend
 * handles it itself; `part.set-state@1` on `part.*` is this action, and custom reducers never
 * receive it.
 */
export const PART_STATE_ASSIGN = 'assign'

/**
 * Reserved action type of a state patch: `{ ops, derive? }`, applied by the host's
 * `applyStatePatch`; `state.patch@1` on `part.*` is this action, and custom reducers never receive
 * it.
 */
export const PART_STATE_PATCH = 'patch'

/**
 * Node `state` declaration: `reducer` names a `defineReducer` id (omitted: the built-in path
 * assignment reducer); `initial` fields (literals and value references) are evaluated once when the
 * instance mounts and win over same-named fields seeded from props.
 */
export type IPartStateDeclaration = {
  readonly reducer?: string
  readonly initial?: Readonly<Record<string, IArgValue>>
}

/**
 * Eject form of a node's part state: a custom `reducer` generates `const [state, dispatch] =
 * useReducer(reduce, initial)`; no reducer and exactly one field whose initial value is a string,
 * number or boolean generates `const [x, setX] = useState(initial)`; anything else generates
 * `useReducer` with the built-in path assignment reducer (`reducer: PART_STATE_ASSIGN`).
 */
export type IPartStatePlan =
  | {
      readonly hook: 'useReducer'
      /** Reducer id, or `PART_STATE_ASSIGN` for the built-in path assignment reducer. */
      readonly reducer: string
      readonly initial: Readonly<Record<string, IArgValue>>
      readonly bind: readonly [string, string]
    }
  | {
      readonly hook: 'useState'
      /** The one state field. */
      readonly field: string
      readonly initial: string | number | boolean
      readonly bind: readonly [string, string]
    }

/** True for an initial value `useState` takes as it is (string, number or boolean). */
function isSimpleInitial(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

/** Part state eject plan of a node; undefined for a node without `state`. Deterministic. */
export function planPartState(node: IPartNode): IPartStatePlan | undefined {
  if (node.state === undefined) return undefined
  /** Authored initial fields. */
  const initial = node.state.initial ?? {}
  if (node.state.reducer !== undefined)
    return { hook: 'useReducer', reducer: node.state.reducer, initial, bind: ['state', 'dispatch'] }
  /** Field names of the initial state. */
  const fields = Object.keys(initial)
  /** The only field, when there is exactly one. */
  const only = fields.length === 1 ? fields[0] : undefined
  /** Initial value of the only field. */
  const value = only === undefined ? undefined : initial[only]
  if (only !== undefined && isSimpleInitial(value))
    return {
      hook: 'useState',
      field: only,
      initial: value,
      bind: [only, `set${only.slice(0, 1).toUpperCase()}${only.slice(1)}`]
    }
  return { hook: 'useReducer', reducer: PART_STATE_ASSIGN, initial, bind: ['state', 'dispatch'] }
}
