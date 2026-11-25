/**
 * TanStack Router v1 adapter plugin entry (`plugins/router-tanstack/plugin.ts`): Dynamically
 * registers the `'tanstack'` app emitter into the framework plugin registry.
 */
import type { IPartPlugin } from '@migaia/part-host'
import { wrapGeneratedAppRoot } from '@migaia/part-plugin-react'
import { emitRouterApp } from '@migaia/part-plugin-router'

/** TanStack Router plugin definition loaded by `scanProject`. */
const tanstackRouterPlugin: IPartPlugin = {
  name: 'router-tanstack',
  routerEmitters: {
    tanstack: {
      name: 'tanstack',
      emitApp(project, appFile, rootWrappers) {
        return wrapGeneratedAppRoot(
          emitRouterApp(project, appFile, 'tanstack'),
          appFile,
          rootWrappers
        )
      }
    }
  }
}

export default tanstackRouterPlugin
