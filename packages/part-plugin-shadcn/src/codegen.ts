/**
 * `@migaia/part-plugin-shadcn/codegen`: Configurable `@migaia/part-host/sdk` plugin registering
 * namespaced `shadcn:*` parts (core primitives + optional tree-shaken heavy subpaths: `calendar`,
 * `carousel`, `command`, `code-block`, `drawer`, `input-otp`, `resizable`, `toast`).
 */
import {
  definePartLibraryPlugin,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `shadcnCodegenPlugin(options)`. */
export type IShadcnCodegenPluginOptions = {
  /**
   * Register tree-shaken heavy subpaths (`calendar`, `command`, `code-block`, etc.; default:
   * `true`).
   */
  readonly heavySubpaths?: boolean
  /** Whitelist of `shadcn:*` part ids to register. */
  readonly include?: readonly string[]
  /** `shadcn:*` part ids to exclude. */
  readonly exclude?: readonly string[]
}

/** Core shadcn UI library definitions. */
const SHADCN_CORE_DEFINITIONS: readonly IPluginUnitDefinition[] = [
  {
    id: 'shadcn:button',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Button',
      props: {
        label: 'string',
        variant: {
          type: 'string',
          options: ['default', 'outline', 'secondary', 'ghost', 'destructive', 'link']
        },
        size: { type: 'string', options: ['default', 'xs', 'sm', 'lg'] },
        disabled: 'boolean'
      },
      events: ['press']
    }
  },
  {
    id: 'shadcn:input',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Input',
      props: { value: 'string', placeholder: 'string', type: 'string', disabled: 'boolean' },
      events: ['change', 'submit']
    }
  },
  {
    id: 'shadcn:textarea',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Textarea',
      props: { value: 'string', placeholder: 'string', rows: 'number' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:select',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Select',
      props: { value: 'string', options: 'array', placeholder: 'string' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:switch',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Switch',
      props: { checked: 'boolean', label: 'string', disabled: 'boolean' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:checkbox',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Checkbox',
      props: { checked: 'boolean', label: 'string', disabled: 'boolean' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:tabs',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Tabs',
      container: true,
      props: { value: 'string', tabs: 'array' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:card',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Card',
      container: true,
      props: { title: 'string', description: 'string' },
      events: []
    }
  },
  {
    id: 'shadcn:badge',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Badge',
      props: {
        text: 'string',
        variant: { type: 'string', options: ['default', 'secondary', 'outline', 'destructive'] }
      },
      events: []
    }
  },
  {
    id: 'shadcn:text',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Text',
      props: { text: 'string', variant: 'string' },
      events: []
    }
  },
  {
    id: 'shadcn:data-table',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'DataTable',
      props: {
        columns: 'columns',
        rows: 'array',
        source: 'resource',
        emptyText: 'string',
        caption: 'string'
      },
      events: ['rowAction']
    }
  },
  {
    id: 'shadcn:scroll-area',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'ScrollArea',
      container: true,
      props: {},
      events: []
    }
  },
  {
    id: 'shadcn:tooltip',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Tooltip',
      container: true,
      props: { content: 'string' },
      events: []
    }
  },
  {
    id: 'shadcn:dialog',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Dialog',
      container: true,
      props: { open: 'boolean', title: 'string', description: 'string' },
      events: ['openChange']
    }
  },
  {
    id: 'shadcn:progress',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Progress',
      props: { value: 'number', max: 'number' },
      events: []
    }
  },
  {
    id: 'shadcn:skeleton',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Skeleton',
      props: { width: 'string', height: 'string' },
      events: []
    }
  }
]

/** Tree-shaken heavy shadcn subpath definitions. */
const SHADCN_HEAVY_DEFINITIONS: readonly IPluginUnitDefinition[] = [
  {
    id: 'shadcn:calendar',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/calendar',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Calendar',
      props: { selected: 'string' },
      events: ['select']
    }
  },
  {
    id: 'shadcn:carousel',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/carousel',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Carousel',
      container: true,
      props: {},
      events: []
    }
  },
  {
    id: 'shadcn:command',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/command',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Command',
      container: true,
      props: { placeholder: 'string' },
      events: ['select']
    }
  },
  {
    id: 'shadcn:code-block',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/code-block',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'CodeBlock',
      props: { code: 'string', language: 'string' },
      events: []
    }
  },
  {
    id: 'shadcn:drawer',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/drawer',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Drawer',
      container: true,
      props: { open: 'boolean' },
      events: ['openChange']
    }
  },
  {
    id: 'shadcn:input-otp',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/input-otp',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'InputOtp',
      props: { value: 'string', maxLength: 'number' },
      events: ['change']
    }
  },
  {
    id: 'shadcn:resizable',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/resizable',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Resizable',
      container: true,
      props: {},
      events: []
    }
  },
  {
    id: 'shadcn:toast',
    kind: 'part',
    moduleSpecifier: '@migaia/part-plugin-shadcn/toast',
    config: {
      kind: 'part',
      library: 'shadcn',
      component: 'Toaster',
      props: { position: 'string' },
      events: []
    }
  }
]

/** Creates a configurable shadcn UI library plugin (`shadcn:*`) for `createPartHost`. */
export function shadcnCodegenPlugin(options: IShadcnCodegenPluginOptions = {}): IPartHostPlugin {
  /** Base list before include/exclude filtering. */
  const base =
    options.heavySubpaths === false
      ? SHADCN_CORE_DEFINITIONS
      : [...SHADCN_CORE_DEFINITIONS, ...SHADCN_HEAVY_DEFINITIONS]
  /** Included id set when specified. */
  const include = options.include ? new Set(options.include) : undefined
  /** Excluded id set when specified. */
  const exclude = options.exclude ? new Set(options.exclude) : undefined
  /** Final filtered definitions. */
  const definitions =
    !include && !exclude
      ? base
      : base.filter(
          (def) => (!include || include.has(def.id)) && (!exclude || !exclude.has(def.id))
        )
  return definePartLibraryPlugin({
    name: 'part-shadcn',
    definitions
  })
}
