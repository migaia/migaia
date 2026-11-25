/**
 * React Router v8 adapter plugin entry (`plugins/router-react-router/plugin.ts`): Dynamically
 * registers the `'react-router'` app emitter into the framework plugin registry.
 */
import type { IPartPlugin } from '@migaia/part-host'
import { wrapGeneratedAppRoot } from '@migaia/part-plugin-react'
import { emitRouterApp } from '@migaia/part-plugin-router'

/** React Router plugin definition loaded by `scanProject`. */
const reactRouterPlugin: IPartPlugin = {
  name: 'router-react-router',
  routerEmitters: {
    'react-router': {
      name: 'react-router',
      emitApp(project, appFile, rootWrappers) {
        return wrapGeneratedAppRoot(
          emitRouterApp(project, appFile, 'react-router'),
          appFile,
          rootWrappers
        )
      }
    }
  }
}

export default reactRouterPlugin
