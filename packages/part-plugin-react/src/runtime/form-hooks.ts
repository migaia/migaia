/**
 * Isolated per-field React form hook (`framework/react/form-hooks.ts`, D21 / State R18): Subscribes
 * a component to ONE field of a `FormRuntime` via `subscribeField`, ensuring that editing one field
 * in a 200-field form re-renders ONLY that single field component.
 */
import { useCallback, useSyncExternalStore } from 'react'
import type { FormRuntime, IFormFieldSnapshot } from '@migaia/part-runtime'

/** Return handle of `useFormField` exposing field state, ARIA props, and bound setters. */
export type IUseFormFieldResult<V = unknown> = IFormFieldSnapshot<V> & {
  readonly setValue: (value: V) => void
  readonly setInputValue: (raw: string) => void
}

/**
 * Subscribes exclusively to `field` on `runtime`. Sibling fields do not re-render when `field`
 * changes because `FormRuntime.subscribeField` only notifies listeners of changed fields.
 */
export function useFormField<
  T extends Readonly<Record<string, unknown>>,
  K extends keyof T & string
>(runtime: FormRuntime<T>, field: K): IUseFormFieldResult<T[K]> {
  /** Stable per-field subscribe callback bound to `(runtime, field)`. */
  const subscribe = useCallback(
    (listener: () => void) => runtime.subscribeField(field, listener),
    [runtime, field]
  )
  /** Stable per-field snapshot reader. */
  const getSnapshot = useCallback(() => runtime.getFieldSnapshot(field), [runtime, field])
  /** Current isolated snapshot for `field`. */
  const snapshot = useSyncExternalStore(subscribe, getSnapshot)
  /** Bound typed value setter for `field`. */
  const setValue = useCallback((value: T[K]) => runtime.setValue(field, value), [runtime, field])
  /** Bound raw string input setter invoking registered `parse` transform. */
  const setInputValue = useCallback(
    (raw: string) => runtime.setInputValue(field, raw),
    [runtime, field]
  )
  return { ...snapshot, setValue, setInputValue }
}
