/**
 * React 19 mount helper for jsdom unit tests of the runtime and shell modules: renders into a fresh
 * `<div>` under `document.body` inside `act`, so effects and store subscriptions run before
 * assertions.
 */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

/** Mounted root returned by `mount`. */
export type IMounted = {
  readonly container: HTMLDivElement
  readonly rerender: (element: ReactNode) => Promise<void>
  readonly unmount: () => Promise<void>
}

/** Tells React that updates are wrapped in `act`, so it does not warn. */
function enableAct(): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
}

/** Owns one React root and its container for the life of a test. */
class MountedRoot implements IMounted {
  /** Host element the root renders into. */
  readonly container: HTMLDivElement
  /** React root rendering into `container`. */
  readonly #root: Root

  /** Creates the container and the root; nothing is rendered yet. */
  constructor() {
    this.container = document.createElement('div')
    document.body.appendChild(this.container)
    this.#root = createRoot(this.container)
  }

  /** Renders `element`, flushing effects. */
  rerender = async (element: ReactNode): Promise<void> => {
    await act(async () => {
      this.#root.render(element)
    })
  }

  /** Unmounts the tree (running effect cleanups) and removes the container. */
  unmount = async (): Promise<void> => {
    await act(async () => {
      this.#root.unmount()
    })
    this.container.remove()
  }
}

/** Mounts `element` into a fresh container under `document.body`. */
export async function mount(element: ReactNode): Promise<IMounted> {
  enableAct()
  /** Root of this mount. */
  const root = new MountedRoot()
  await root.rerender(element)
  return root
}

/** Runs `change` inside `act` so React flushes the resulting renders and effects. */
export async function flush(change?: () => unknown): Promise<void> {
  await act(async () => {
    await change?.()
  })
}
