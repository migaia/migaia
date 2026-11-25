/**
 * Public entry of `@migaia/part-plugin-react/codegen`: Exposes `reactTarget` and configurable
 * `reactCodegenPlugin(options?)` built on `@migaia/part-host/sdk`.
 */
import {
  definePartTargetPlugin,
  type IGenerateTarget,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'
import { reactTarget } from './target.ts'

export { reactTarget } from './target.ts'

/** Options accepted by `reactCodegenPlugin(options)`. */
export type IReactCodegenPluginOptions = {
  /** Target name registered on `PartHost` (default: `'react'`). */
  readonly targetName?: string
  /** Default dev-marker emission when `options.dev` is omitted during `host.codegen.emit`. */
  readonly devMarkers?: boolean
  /** Optional React-specific extra unit definitions registered alongside the target. */
  readonly extraDefinitions?: readonly IPluginUnitDefinition[]
}

/** Creates a configurable React TSX target plugin for `createPartHost`. */
export function reactCodegenPlugin(options: IReactCodegenPluginOptions = {}): IPartHostPlugin {
  /** Resolved target name. */
  const name = options.targetName ?? reactTarget.name
  /** Target wrapper applying configured name and default `devMarkers` option. */
  const target: IGenerateTarget =
    name === reactTarget.name && options.devMarkers === undefined
      ? reactTarget
      : {
          name,
          emit: (project, graph, emitOptions) =>
            reactTarget.emit(project, graph, {
              ...emitOptions,
              dev: emitOptions.dev ?? options.devMarkers
            })
        }
  return definePartTargetPlugin({
    name: `part-target-${name}`,
    target,
    ...(options.extraDefinitions ? { definitions: options.extraDefinitions } : {})
  })
}
