/** Shared React 19 mount/unmount helper for Chromium browser tests (`test/helpers/react-mount.ts`). */
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

/** Active mounted React test root handle. */
export type IMountedTestRoot = {
  readonly container: HTMLDivElement
  readonly rerender: (element: ReactNode) => Promise<void>
  readonly unmount: () => Promise<void>
}

/** Enables React 19 `act()` support in browser test environments. */
function enableActEnvironment(): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
}

/** Mounts a React element into a fresh `<div>` attached to `document.body`. */
export async function mountReact(element: ReactNode): Promise<IMountedTestRoot> {
  enableActEnvironment()
  /** Host container appended to `document.body`. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React 19 root managing `container`. */
  const root: Root = createRoot(container)
  await act(async () => {
    root.render(element)
  })
  return {
    container,
    async rerender(next: ReactNode): Promise<void> {
      await act(async () => {
        root.render(next)
      })
    },
    async unmount(): Promise<void> {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  }
}
