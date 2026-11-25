/**
 * `@migaia/part-layouts/codegen`: Configurable `@migaia/part-host/sdk` plugin registering
 * namespaced layout primitives (`layout:shell`, `layout:sidebar`, `layout:stack`, `layout:grid`,
 * `layout:free-canvas`, `layout:split`).
 */
import {
  definePartLibraryPlugin,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `layoutsCodegenPlugin(options)`. */
export type ILayoutsCodegenPluginOptions = {
  /** Whitelist of layout unit ids to register (default: all built-in layouts). */
  readonly include?: readonly string[]
  /** Layout unit ids to omit. */
  readonly exclude?: readonly string[]
}

/** Built-in layout primitive definitions. */
const LAYOUT_DEFINITIONS: readonly IPluginUnitDefinition[] = [
  {
    id: 'layout:shell',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'LayoutShell',
      container: true,
      props: {},
      events: []
    }
  },
  {
    id: 'layout:sidebar',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'LayoutSidebar',
      container: true,
      props: { side: { type: 'string', options: ['left', 'right'] } },
      events: []
    }
  },
  {
    id: 'layout:stack',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'LayoutStack',
      container: true,
      props: { direction: { type: 'string', options: ['row', 'column'] }, gap: 'number' },
      events: []
    }
  },
  {
    id: 'layout:grid',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'LayoutGrid',
      container: true,
      props: { columns: 'number', gap: 'number' },
      events: []
    }
  },
  {
    id: 'layout:free-canvas',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'FreeCanvas',
      container: true,
      layout: 'free',
      props: { height: 'number' },
      events: []
    }
  },
  {
    id: 'layout:split',
    kind: 'part',
    moduleSpecifier: '@migaia/part-layouts',
    config: {
      kind: 'part',
      library: 'layout',
      component: 'LayoutSplit',
      container: true,
      props: { direction: { type: 'string', options: ['horizontal', 'vertical'] } },
      events: []
    }
  }
]

/** Filters definitions by optional `include` and `exclude` sets in O(n). */
function filterDefinitions(
  defs: readonly IPluginUnitDefinition[],
  options: ILayoutsCodegenPluginOptions
): readonly IPluginUnitDefinition[] {
  /** Included id set when specified. */
  const include = options.include ? new Set(options.include) : undefined
  /** Excluded id set when specified. */
  const exclude = options.exclude ? new Set(options.exclude) : undefined
  if (!include && !exclude) return defs
  return defs.filter(
    (def) => (!include || include.has(def.id)) && (!exclude || !exclude.has(def.id))
  )
}

/** Creates a configurable layouts plugin (`layout:*`) for `createPartHost`. */
export function layoutsCodegenPlugin(options: ILayoutsCodegenPluginOptions = {}): IPartHostPlugin {
  return definePartLibraryPlugin({
    name: 'part-layouts',
    definitions: filterDefinitions(LAYOUT_DEFINITIONS, options)
  })
}
