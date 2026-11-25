/**
 * `@migaia/part-plugin-router/codegen`: Configurable `@migaia/part-host/sdk` plugin for
 * engine-agnostic routing parts (`router:outlet`, `router:link`), navigation effect
 * (`router:navigate`), location/params/context hooks (`router:use-location`, `router:use-params`,
 * `router:use-context`), and `routes.manifest.json` emission.
 */
import {
  definePartLibraryPlugin,
  type IPartEmitPayload,
  type IPartHostPlugin
} from '@migaia/part-host/sdk'
import { resolvePageRoutePath } from './match.ts'

/** Options accepted by `routerCodegenPlugin(options)`. */
export type IRouterCodegenPluginOptions = {
  /** Filename for the emitted route manifest (default: `'routes.manifest.json'`). */
  readonly manifestFile?: string
  /** Whether to emit the route manifest during the `emit` pipeline (default: `true`). */
  readonly emitManifest?: boolean
}

/** Optional route metadata fields attached to scanned pages by `@migaia/part-host`. */
type IPageRouteMeta = {
  readonly id: string
  readonly route?: string
  readonly parent?: string
  readonly guard?: string
  readonly dynamic?: boolean
}

/** Creates a configurable core router plugin (`router:*`) for `createPartHost`. */
export function routerCodegenPlugin(options: IRouterCodegenPluginOptions = {}): IPartHostPlugin {
  /** Manifest filename relative to `outDir`. */
  const manifestFile = options.manifestFile ?? 'routes.manifest.json'
  /** Whether manifest emission is enabled. */
  const emitManifest = options.emitManifest ?? true
  return definePartLibraryPlugin({
    name: 'part-router',
    definitions: [
      {
        id: 'router:outlet',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: {
          kind: 'part',
          library: 'router',
          component: 'RouterOutlet',
          container: true,
          props: { name: 'string' },
          events: []
        }
      },
      {
        id: 'router:link',
        kind: 'part',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: {
          kind: 'part',
          library: 'router',
          component: 'RouterLink',
          container: true,
          props: { to: 'string', replace: 'boolean', label: 'string' },
          events: ['press']
        }
      },
      {
        id: 'router:navigate',
        kind: 'effect',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: { kind: 'effect', run: 'navigateRoute', reads: [], writes: [], resources: [] }
      },
      {
        id: 'router:use-location',
        kind: 'hook',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: {
          kind: 'hook',
          use: 'useRouterLocation',
          result: { pathname: 'string', search: 'string', hash: 'string' }
        }
      },
      {
        id: 'router:use-params',
        kind: 'hook',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: {
          kind: 'hook',
          use: 'useRouteParams',
          result: { params: 'object' }
        }
      },
      {
        id: 'router:use-context',
        kind: 'hook',
        moduleSpecifier: '@migaia/part-plugin-router',
        config: {
          kind: 'hook',
          use: 'useRouteContext',
          result: { context: 'object' }
        }
      }
    ],
    ...(emitManifest
      ? {
          onEmit(payload: IPartEmitPayload) {
            /** Emitted route table manifest for downstream router engines. */
            const manifest = payload.project.pages.map((rawPage, idx) => {
              /** Page with optional dynamic route metadata. */
              const p = rawPage as IPageRouteMeta
              return {
                id: p.id,
                path: resolvePageRoutePath(p, idx),
                module: `./pages/${p.id}.tsx`,
                ...(p.parent !== undefined ? { parent: p.parent } : {}),
                ...(p.guard !== undefined ? { guard: p.guard } : {}),
                ...(p.dynamic !== undefined ? { dynamic: p.dynamic } : {})
              }
            })
            payload.files.set(
              `${payload.options.outDir}/${manifestFile}`,
              `${JSON.stringify(manifest, null, 2)}\n`
            )
          }
        }
      : {})
  })
}
