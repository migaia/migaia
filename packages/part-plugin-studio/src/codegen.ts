/**
 * `@migaia/part-plugin-studio/codegen`: Configurable `@migaia/part-host/sdk` plugin registering
 * ONLY studio-domain primitives (`studio:*`) for `<org|tenant>/<project>/studio` self-hosted
 * editors. Generic UI widgets belong to their respective UI library namespaces (`shadcn:*`,
 * `antd:*`, `formily:*`, `layout:*`) and are rejected under `studio:*` by the `check` pipeline.
 */
import {
  definePartLibraryPlugin,
  type IPartCheckPayload,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `studioCodegenPlugin(options)`. */
export type IStudioCodegenPluginOptions = {
  /** Reject generic UI widget names declared under `studio:*` during `check` (default: `true`). */
  readonly enforceNamespace?: boolean
  /** Optional additional studio-domain definitions to register. */
  readonly extraDefinitions?: readonly IPluginUnitDefinition[]
}

/** Generic UI widget names forbidden under the `studio:` namespace to preserve multi-library naming. */
const FORBIDDEN_GENERIC_STUDIO_PARTS: ReadonlySet<string> = new Set([
  'studio:button',
  'studio:input',
  'studio:textarea',
  'studio:select',
  'studio:switch',
  'studio:checkbox',
  'studio:tabs',
  'studio:card',
  'studio:badge',
  'studio:text',
  'studio:dialog',
  'studio:drawer',
  'studio:tooltip',
  'studio:table',
  'studio:data-table',
  'studio:shell',
  'studio:toolbar',
  'studio:sidebar',
  'studio:stack',
  'studio:grid'
])

/** Built-in studio-domain primitive definitions. */
const STUDIO_DEFINITIONS: readonly IPluginUnitDefinition[] = [
  {
    id: 'studio:canvas',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioCanvas',
      props: {
        targetUrl: 'string',
        selectedNodeId: 'string',
        hoveredNodeId: 'string',
        viewport: { type: 'string', options: ['desktop', 'tablet', 'mobile'] },
        zoom: 'number'
      },
      events: ['selectNode', 'hoverNode', 'dropPart', 'ready']
    }
  },
  {
    id: 'studio:outline',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioOutline',
      props: {
        nodes: 'array',
        selectedNodeId: 'string',
        hoveredNodeId: 'string',
        filter: 'string'
      },
      events: ['select', 'hover', 'reorder', 'remove']
    }
  },
  {
    id: 'studio:palette-item',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioPaletteItem',
      props: { partId: 'string', library: 'string', label: 'string', category: 'string' },
      events: ['insert', 'dragStart']
    }
  },
  {
    id: 'studio:column-editor',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioColumnEditor',
      props: { columns: 'columns', availableCells: 'array' },
      events: ['change']
    }
  },
  {
    id: 'studio:inspector-props',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioInspectorProps',
      props: {
        node: 'object',
        partMeta: 'object',
        stores: 'array',
        derives: 'array',
        resources: 'array',
        messages: 'array'
      },
      events: ['updateProp', 'bindProp', 'updateEvent']
    }
  },
  {
    id: 'studio:store-card',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioStoreCard',
      props: { storeId: 'string', fields: 'object', liveState: 'object' },
      events: ['patchField', 'reset']
    }
  },
  {
    id: 'studio:source-row',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioSourceRow',
      props: {
        resourceId: 'string',
        protocol: { type: 'string', options: ['fetch', 'xhr', 'ws', 'sse'] },
        endpoint: 'string',
        status: 'string'
      },
      events: ['refetch', 'inspect']
    }
  },
  {
    id: 'studio:derive-row',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: {
      kind: 'part',
      library: 'studio',
      component: 'StudioDeriveRow',
      props: { deriveId: 'string', deps: 'array', previewValue: 'object' },
      events: ['inspect']
    }
  },
  {
    id: 'studio:live-tick',
    kind: 'hook',
    moduleSpecifier: '@migaia/part-plugin-studio',
    config: { kind: 'hook', use: 'useStudioLiveTick' }
  }
]

/** Rejects generic UI widgets declared under `studio:*` during `check`. */
function checkStudioNamespace(payload: IPartCheckPayload): void {
  for (const unit of payload.project.units.values()) {
    if (unit.kind !== 'part') continue
    /** Normalized `<library>:<part>` candidate checked against the forbidden generic list. */
    const normalized = unit.id.startsWith('studio-')
      ? `studio:${unit.id.slice('studio-'.length)}`
      : unit.id
    if (!FORBIDDEN_GENERIC_STUDIO_PARTS.has(normalized)) continue
    payload.findings.push({
      level: 'error',
      path: unit.file ?? unit.path,
      message: `generic widget "${unit.id}" must use its UI library namespace (e.g. shadcn:*, layout:*, antd:*) instead of studio:*`
    })
  }
}

/** Creates a configurable studio-domain plugin (`studio:*`) for `createPartHost`. */
export function studioCodegenPlugin(options: IStudioCodegenPluginOptions = {}): IPartHostPlugin {
  /** Whether generic `studio:*` widget rejection runs during `check`. */
  const enforceNamespace = options.enforceNamespace ?? true
  return definePartLibraryPlugin({
    name: 'part-studio',
    definitions: [...STUDIO_DEFINITIONS, ...(options.extraDefinitions ?? [])],
    ...(enforceNamespace ? { onCheck: checkStudioNamespace } : {})
  })
}
