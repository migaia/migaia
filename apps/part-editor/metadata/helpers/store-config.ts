/**
 * Next config of a project store after one change from its Data tab card: a new lifecycle scope,
 * persistence turned on or off, or the actions typed as `add: id, qty; clear:`. `save-store` writes
 * the result.
 */
import { defineHelper } from '@migaia/part-host'
import type { IState } from '../types.ts'
import { nameListsText, parseNameLists, type INameLists } from './name-lists.ts'

/** One store card change: the scope picked, the persist switch position, or the typed actions. */
export type IStoreConfigChange =
  | { readonly scope: string }
  | { readonly persist: boolean }
  | { readonly actions: string }

/** Persistence a store gets when its switch is turned on. */
const LOCAL_PERSIST = { storage: 'local', version: 1 } as const

/**
 * Config of store `id` with `change` applied and without the `kind` tag, or `undefined` when the
 * project has no such store or the change names no scope, persist position or actions.
 */
export function nextStoreConfig(
  state: IState | undefined,
  id: string,
  change: IStoreConfigChange
): Record<string, unknown> | undefined {
  /** Store unit being changed. */
  const unit = state?.units.find((u) => u.kind === 'store' && u.id === id)
  if (unit === undefined) return undefined
  const { kind: _kind, ...config } = (unit.config ?? {}) as Record<string, unknown>
  if ('scope' in change) return { ...config, scope: change.scope }
  if ('actions' in change) return withActions(config, change.actions)
  if (typeof change.persist !== 'boolean') return undefined
  if (change.persist) return { ...config, persist: LOCAL_PERSIST }
  const { persist: _persist, ...rest } = config
  return rest
}

/**
 * `config` with the actions typed as `typed`; without actions when none is typed; undefined when
 * the typed actions are the stored ones, so leaving the field unchanged writes nothing.
 */
function withActions(
  config: Record<string, unknown>,
  typed: string
): Record<string, unknown> | undefined {
  /** Typed actions. */
  const actions = parseNameLists(typed)
  if (nameListsText(actions) === nameListsText(config.actions as INameLists | undefined))
    return undefined
  const { actions: _actions, ...rest } = config
  return Object.keys(actions).length > 0 ? { ...rest, actions } : rest
}

export default defineHelper({})
