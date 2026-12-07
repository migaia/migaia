/**
 * React codegen target orchestrator (`@migaia/part-plugin-react` equivalent in the POC). Composes
 * built-in and dynamically registered plugin `ILayerEmitter` / `IRouterAppEmitter` /
 * `IResourceEmitter` root wrappers with ZERO hardcoded plugin imports in `framework/`.
 */
import { join } from 'node:path'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import type { IAppRootWrapper } from '@migaia/part-host'
import type { IProject } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'
import { attrsLayerEmitter } from './emitters/attrs.ts'
import { behaviorLayerEmitter } from './emitters/behavior.ts'
import { bindingsLayerEmitter } from './emitters/bindings.ts'
import { emitBoot } from './emitters/boot.ts'
import { conditionLayerEmitter } from './emitters/condition.ts'
import { contextLayerEmitter } from './emitters/context.ts'
import { eventsLayerEmitter } from './emitters/events.ts'
import { agentLayerEmitter } from './emitters/agent.ts'
import { fieldLayerEmitter } from './emitters/field.ts'
import { formLayerEmitter } from './emitters/form.ts'
import { hooksLayerEmitter } from './emitters/hooks.ts'
import { emitApp, emitPage } from './emitters/page.ts'
import { propsLayerEmitter } from './emitters/props.ts'
import { emitThemesCss } from './emitters/theme.ts'
import { templateLayerEmitter } from './emitters/template.ts'
import { emitWiring } from './emitters/wiring.ts'
import type { IGenerateOptions, IGenerateTarget, ILayerEmitter } from './layer-emitter.ts'

export type { IGenerateOptions, IGenerateTarget, ILayerEmitter }

/** Default built-in node-layer emitters executed in deterministic phase order. */
export const DEFAULT_LAYER_EMITTERS: readonly ILayerEmitter[] = [
  hooksLayerEmitter,
  formLayerEmitter,
  fieldLayerEmitter,
  contextLayerEmitter,
  conditionLayerEmitter,
  propsLayerEmitter,
  bindingsLayerEmitter,
  behaviorLayerEmitter,
  attrsLayerEmitter,
  eventsLayerEmitter,
  agentLayerEmitter,
  templateLayerEmitter
]

/** Default order for root wrappers that do not declare an explicit `order`. */
const DEFAULT_WRAPPER_ORDER = 50

/** Inserts a root wrapper into `out` in ascending `order` without calling `.sort()`. */
function insertWrapperOrdered(
  out: IAppRootWrapper[],
  seen: Set<string>,
  wrapper: IAppRootWrapper
): void {
  const key = `${wrapper.modulePath}#${wrapper.component}`
  if (seen.has(key)) return
  seen.add(key)
  const order = wrapper.order ?? DEFAULT_WRAPPER_ORDER
  let pos = out.length
  for (let i = 0; i < out.length; i += 1) {
    if ((out[i].order ?? DEFAULT_WRAPPER_ORDER) > order) {
      pos = i
      break
    }
  }
  out.splice(pos, 0, wrapper)
}

/**
 * Dev-only wrapper every preview gets, whatever plugins the project enables: it sends the preview's
 * problems to the dev server for the agent. Outermost, so it sees errors of every other wrapper.
 */
const DEV_PROBLEM_WRAPPER: IAppRootWrapper = {
  modulePath: '@migaia/part-plugin-react/shell',
  component: 'DevProblemReporter',
  order: 0,
  devOnly: true
}

/**
 * Collects deduplicated root Provider wrappers in ascending `order`, stripping `devOnly` wrappers
 * when `!dev`.
 */
function collectActiveRootWrappers(project: IProject, dev: boolean): readonly IAppRootWrapper[] {
  /** Ordered list of active root wrappers. */
  const out: IAppRootWrapper[] = []
  /** Dedup set keyed by `<modulePath>#<component>`. */
  const seen = new Set<string>()
  if (dev) insertWrapperOrdered(out, seen, DEV_PROBLEM_WRAPPER)
  for (const wrapper of project.pluginRegistry.appRootWrappers) {
    if (wrapper.devOnly === true && !dev) continue
    insertWrapperOrdered(out, seen, wrapper)
  }
  for (const resolveWrappers of project.pluginRegistry.appRootWrapperResolvers) {
    for (const wrapper of resolveWrappers(project, { dev })) {
      if (wrapper.devOnly === true && !dev) continue
      insertWrapperOrdered(out, seen, wrapper)
    }
  }
  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'resource' || unit.config.emit === undefined) continue
    const emitter = project.pluginRegistry.resourceEmitters.get(unit.config.emit)
    for (const wrapper of emitter?.appRootWrappers ?? []) {
      if (wrapper.devOnly === true && !dev) continue
      insertWrapperOrdered(out, seen, wrapper)
    }
  }
  for (const emitter of project.pluginRegistry.formEmitters.values()) {
    for (const wrapper of emitter.appRootWrappers ?? []) {
      if (wrapper.devOnly === true && !dev) continue
      insertWrapperOrdered(out, seen, wrapper)
    }
  }
  return out
}

/**
 * Merges built-in, explicit extra, and dynamically registered plugin layer emitters without
 * duplicates.
 */
function mergeLayerEmitters(
  base: readonly ILayerEmitter[],
  pluginLayers: readonly ILayerEmitter[]
): readonly ILayerEmitter[] {
  if (pluginLayers.length === 0) return base
  /** Deduplicated ordered emitter list. */
  const out: ILayerEmitter[] = [...base]
  /** Already registered emitter names. */
  const seen = new Set(base.map((e) => e.name))
  for (const layer of pluginLayers) {
    if (!seen.has(layer.name)) {
      seen.add(layer.name)
      out.push(layer)
    }
  }
  return out
}

/** Creates a React codegen target extended with optional explicit `ILayerEmitter` instances. */
export function createReactTarget(extraEmitters: readonly ILayerEmitter[] = []): IGenerateTarget {
  /** Base built-in plus caller-supplied emitters. */
  const baseEmitters: readonly ILayerEmitter[] =
    extraEmitters.length === 0
      ? DEFAULT_LAYER_EMITTERS
      : [...DEFAULT_LAYER_EMITTERS, ...extraEmitters]
  return {
    name: 'react',
    emit(project, graph, options) {
      /** Project after applying any registered build-time enhancers (`beforeEmit`). */
      let activeProject = project
      for (const enhancer of project.pluginRegistry.enhancers) {
        const next = enhancer.beforeEmit?.(activeProject, options)
        if (next !== undefined) activeProject = next
      }
      /** Active layer emitters including all dynamically registered plugin layers. */
      const emitters = mergeLayerEmitters(baseEmitters, activeProject.pluginRegistry.layerEmitters)
      /** Map of absolute output path -> generated file contents. */
      const files = new Map<string, string>()
      /** Path of the emitted `wiring.ts` module. */
      const wiringFile = join(options.outDir, 'wiring.ts')
      files.set(wiringFile, emitWiring(activeProject, wiringFile, options.dev))
      /** Optional generated `boot.ts` module from `project.config.boot`. */
      const bootFile = join(options.outDir, 'boot.ts')
      const bootCode = emitBoot(activeProject, bootFile, wiringFile)
      if (bootCode !== undefined) {
        files.set(bootFile, bootCode)
      }
      /** Optional generated CSS custom properties from `themes/*.ts` units. */
      const themeCss = emitThemesCss(activeProject)
      if (themeCss !== undefined) {
        files.set(join(options.outDir, 'theme.css'), themeCss)
      }
      for (const page of activeProject.pages) {
        /** Path of the emitted page TSX module. */
        const file = join(options.outDir, 'pages', `${page.id}.tsx`)
        files.set(file, emitPage(activeProject, page, file, wiringFile, options.dev, emitters))
      }
      /** Active plugin root wrappers (`devOnly` wrappers stripped when `options.dev === false`). */
      const rootWrappers = collectActiveRootWrappers(activeProject, options.dev)
      /** Path of the emitted app entry TSX module. */
      const appFile = join(options.outDir, 'app.tsx')
      if (activeProject.config.router !== undefined) {
        const routerEmitter = activeProject.pluginRegistry.routerEmitters.get(
          activeProject.config.router
        )
        if (routerEmitter === undefined) {
          throw createHostError(
            HostErrorCode.UNKNOWN_PLUGIN_EXTENSION,
            hostErrorText.unknownPluginExtension('router engine', activeProject.config.router, [
              ...activeProject.pluginRegistry.routerEmitters.keys()
            ])
          )
        }
        files.set(appFile, routerEmitter.emitApp(activeProject, appFile, rootWrappers))
      } else {
        files.set(appFile, emitApp(activeProject, appFile, rootWrappers))
      }
      files.set(join(options.outDir, 'graph.json'), `${JSON.stringify(graph, null, 2)}\n`)
      return files
    }
  }
}

/** Default React codegen target implementation (`IGenerateTarget`). */
export const reactTarget: IGenerateTarget = createReactTarget()
