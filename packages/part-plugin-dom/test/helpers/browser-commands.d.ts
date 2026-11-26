import type { IPage } from '@migaia/part-host'

/** Finding shape returned by the Node-side `checkPageFixture` browser command. */
export type IBrowserCheckFinding = {
  readonly level: 'error' | 'warning'
  readonly path: string
  readonly message: string
}

declare module 'vitest/browser' {
  // Module augmentation requires `interface` in TypeScript.
  interface BrowserCommands {
    checkPageFixture: (page: IPage) => Promise<readonly IBrowserCheckFinding[]>
    scanLegacyServices: () => Promise<readonly string[]>
  }
}
