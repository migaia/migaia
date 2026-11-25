/**
 * React codegen target (`@migaia/part-plugin-react/codegen`): Implements `IGenerateTarget` from
 * `@migaia/part-host/codegen`. Emits idiomatic React TSX for BOTH local project units and external
 * namespaced library plugins (`shadcn:*`, `antd:*`, `formily:*`, `antv:*`, `element:*`,
 * `chart:echarts`, `chart:lightweight`, `chart:vega`, `chart:recharts`, `graphics:shader`,
 * `graphics:scene`, `layout:*`, `workbench:*`, `studio:*`), with full in-place engine switching
 * (`store`, `resource`, `router`, `context`), dynamic layouts, `dynamicPart`, dynamic forms &
 * validation, conditional rendering, and per-library subpath tree-shaking.
 */
import { join } from 'node:path'
import type {
  ICodegenGraph,
  ICodegenProject,
  IGenerateOptions,
  IGenerateTarget
} from '@migaia/part-host/codegen'
import { emitApp, emitRouter } from './emit-app.ts'
import { emitPage } from './emit-page.ts'
import { emitQueryClient, emitWiring } from './emit-wiring.ts'

/** React codegen target (`IGenerateTarget`). */
export const reactTarget: IGenerateTarget = {
  name: 'react',
  emit(project: ICodegenProject, graph: ICodegenGraph, options: IGenerateOptions) {
    /** Emitted virtual file map. */
    const files = new Map<string, string>()
    /** Core runtime specifier. */
    const runtimeCore = options.runtimeCoreSpecifier ?? '@migaia/part-runtime'
    /** React runtime specifier. */
    const runtimeReact = options.runtimeReactSpecifier ?? '@migaia/part-plugin-react/runtime'
    /** Output paths for shared generated modules. */
    const wiringFile = join(options.outDir, 'wiring.ts')
    const queryClientFile = join(options.outDir, 'query-client.ts')
    const routerFile = join(options.outDir, 'router.tsx')
    const appFile = join(options.outDir, 'app.tsx')

    /** Optional `query-client.ts` emitted when TanStack Query or ahooks is selected. */
    const queryClientSrc = emitQueryClient(project)
    if (queryClientSrc !== undefined) files.set(queryClientFile, queryClientSrc)

    files.set(
      wiringFile,
      emitWiring(project, wiringFile, queryClientFile, runtimeCore, runtimeReact)
    )
    for (const page of project.pages) {
      /** Page module file path. */
      const pageFile = join(options.outDir, 'pages', `${page.id}.tsx`)
      files.set(
        pageFile,
        emitPage(
          project,
          page,
          pageFile,
          wiringFile,
          routerFile,
          runtimeCore,
          runtimeReact,
          options.dev
        )
      )
    }
    files.set(routerFile, emitRouter(project, routerFile, wiringFile, runtimeReact))
    files.set(
      appFile,
      emitApp(project, appFile, wiringFile, routerFile, queryClientFile, runtimeReact)
    )
    files.set(join(options.outDir, 'graph.json'), `${JSON.stringify(graph, null, 2)}\n`)
    return files
  }
}
