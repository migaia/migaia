/**
 * `@migaia/part-plugin-graphics/codegen`: Configurable `@migaia/part-host/sdk` plugin registering
 * WebGL2 `graphics:shader`, declarative `graphics:scene`, and the `graphics:use-canvas` hook.
 */
import {
  definePartLibraryPlugin,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `graphicsCodegenPlugin(options)`. */
export type IGraphicsCodegenPluginOptions = {
  /** Register `graphics:shader` (default: `true`). */
  readonly shader?: boolean
  /** Register `graphics:scene` (default: `true`). */
  readonly scene?: boolean
  /** Register `graphics:use-canvas` hook (default: `true`). */
  readonly useCanvas?: boolean
}

/** Creates a configurable graphics plugin (`graphics:*`) for `createPartHost`. */
export function graphicsCodegenPlugin(
  options: IGraphicsCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Enabled graphics definitions. */
  const definitions: IPluginUnitDefinition[] = []
  if (options.shader !== false) {
    definitions.push({
      id: 'graphics:shader',
      kind: 'part',
      moduleSpecifier: '@migaia/part-plugin-graphics',
      config: {
        kind: 'part',
        library: 'graphics',
        component: 'ShaderView',
        props: {
          fragment: 'string',
          uniforms: 'object',
          width: 'number',
          height: 'number',
          animate: 'boolean'
        },
        events: ['error']
      }
    })
  }
  if (options.scene !== false) {
    definitions.push({
      id: 'graphics:scene',
      kind: 'part',
      moduleSpecifier: '@migaia/part-plugin-graphics',
      config: {
        kind: 'part',
        library: 'graphics',
        component: 'ScenePreview',
        props: { document: 'object', width: 'number', height: 'number' },
        events: ['select', 'hover']
      }
    })
  }
  if (options.useCanvas !== false) {
    definitions.push({
      id: 'graphics:use-canvas',
      kind: 'hook',
      moduleSpecifier: '@migaia/part-plugin-graphics',
      config: {
        kind: 'hook',
        use: 'useCanvas',
        args: { animate: 'boolean' },
        result: { ref: 'any' }
      }
    })
  }
  return definePartLibraryPlugin({
    name: 'part-graphics',
    definitions
  })
}
