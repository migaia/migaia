/**
 * React Context and reactive hooks for `plugins/layout` (`plugins/layout/context.ts`): Connects
 * `layout:shell-grid`, `layout:region`, and `layout:splitter` to the active `LayoutController`
 * without prop drilling or per-render closures.
 */
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { ILayoutSnapshot, LayoutController } from './runtime.ts'
import { createLayoutError, LayoutErrorCode } from './storage.ts'

/** React Context carrying the active `LayoutController` provided by `layout:shell-grid`. */
export const LayoutContext = createContext<LayoutController | undefined>(undefined)

/** No-op subscribe function used when `useLayoutSnapshot` runs without a mounted controller. */
function noopSubscribe(): () => void {
  return noopUnsubscribe
}

/** No-op unsubscribe handler paired with `noopSubscribe`. */
function noopUnsubscribe(): void {
  /* intentionally empty */
}

/** Returns `undefined` when no layout controller is present in context. */
function getUndefinedSnapshot(): undefined {
  return undefined
}

/** Returns the active `LayoutController` from context, or `undefined` outside a `layout:shell-grid`. */
export function useOptionalLayoutController(): LayoutController | undefined {
  return useContext(LayoutContext)
}

/**
 * Returns the active `LayoutController` from `LayoutContext`. Throws a coded `part.layout`
 * `CONTEXT_MISSING` error when invoked outside `layout:shell-grid`.
 */
export function useLayoutController(): LayoutController {
  /** Active layout controller resolved from React context. */
  const controller = useContext(LayoutContext)
  if (controller === undefined) {
    throw createLayoutError(
      LayoutErrorCode.CONTEXT_MISSING,
      'useLayoutController requires an ancestor layout:shell-grid (LayoutContext.Provider)'
    )
  }
  return controller
}

/**
 * Subscribes reactively to an owning `LayoutController` snapshot (returns `undefined` when
 * unattached).
 */
export function useLayoutSnapshot(
  controller: LayoutController | undefined
): ILayoutSnapshot | undefined {
  /** Store subscription function bound to the active controller or a no-op fallback. */
  const subscribe = controller !== undefined ? controller.subscribe : noopSubscribe
  /** Snapshot reader bound to the active controller or an undefined fallback. */
  const getSnapshot = controller !== undefined ? controller.getSnapshot : getUndefinedSnapshot
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
