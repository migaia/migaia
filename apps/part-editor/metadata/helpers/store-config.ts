/**
 * Next config of a project store after one change from its Data tab card: a new lifecycle scope, or
 * persistence turned on or off. `save-store` writes the result.
 */
import { defineHelper } from '@migaia/part-host'
import type { IState } from '../types.ts'

/** One store card change: the scope picked, or the persist switch position. */
export type IStoreConfigChange = { readonly scope: string } | { readonly persist: boolean }

/** Persistence a store gets when its switch is turned on. */
const LOCAL_PERSIST = { storage: 'local', version: 1 } as const

/**
 * Config of store `id` with `change` applied and without the `kind` tag, or `undefined` when the
 * project has no such store or the change names neither a scope nor a persist position.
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
  if (typeof change.persist !== 'boolean') return undefined
  if (change.persist) return { ...config, persist: LOCAL_PERSIST }
  const { persist: _persist, ...rest } = config
  return rest
}

export default defineHelper({})
