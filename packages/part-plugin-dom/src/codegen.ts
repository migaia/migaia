/**
 * `@migaia/part-plugin-dom/codegen`: Configurable `@migaia/part-host/sdk` plugin for browser-native
 * capabilities: observers (`visible`/`hidden`/`reach-end`/`resize`/`mutate`), scheduler
 * (`frame`/`idle`/`yield`), clipboard, scroll, page title, focus, window open, motion, media query
 * & environment hooks, plus a `check` pipeline stage enforcing valid observer thresholds `[0, 1]`.
 */
import {
  definePartLibraryPlugin,
  normalizeEventChain,
  type ICodegenPageNode,
  type IPartCheckPayload,
  type IPartHostPlugin,
  type IPluginUnitDefinition
} from '@migaia/part-host/sdk'

/** Options accepted by `domCodegenPlugin(options)`. */
export type IDomCodegenPluginOptions = {
  /** Rejects IntersectionObserver thresholds outside `[0, 1]` during `check` (default: `true`). */
  readonly strictObserverThreshold?: boolean
  /** Optional extra browser-native unit definitions to register alongside built-in `dom:*` units. */
  readonly extraDefinitions?: readonly IPluginUnitDefinition[]
}

/** Built-in browser-native unit definitions owned by `@migaia/part-plugin-dom`. */
const DOM_DEFINITIONS: readonly IPluginUnitDefinition[] = [
  {
    id: 'dom:copy-clipboard',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'copyToClipboard', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:scroll-to',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'scrollToTarget', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:set-title',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'setDocumentTitle', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:focus-node',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'focusNode', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:open-window',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'openWindow', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:animate',
    kind: 'effect',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: { kind: 'effect', run: 'runMotionEffect', reads: [], writes: [], resources: [] }
  },
  {
    id: 'dom:use-media-query',
    kind: 'hook',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: {
      kind: 'hook',
      use: 'useMediaQuery',
      args: { query: 'string' },
      result: { matches: 'boolean' }
    }
  },
  {
    id: 'dom:use-environment',
    kind: 'hook',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: {
      kind: 'hook',
      use: 'useEnvironment',
      result: { online: 'boolean', visible: 'boolean', reducedMotion: 'boolean' }
    }
  },
  {
    id: 'dom:use-observer',
    kind: 'hook',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: {
      kind: 'hook',
      use: 'useDomObserver',
      args: { kind: 'string', threshold: 'number', rootMargin: 'string' },
      result: { active: 'boolean', entry: 'any' }
    }
  },
  {
    id: 'dom:use-scheduler',
    kind: 'hook',
    moduleSpecifier: '@migaia/part-plugin-dom',
    config: {
      kind: 'hook',
      use: 'useDomScheduler',
      args: { mode: 'string' },
      result: { schedule: 'any', cancel: 'any' }
    }
  }
]

/** Recursively checks observer options on every page node. */
function checkDomNode(node: ICodegenPageNode, pagePath: string, payload: IPartCheckPayload): void {
  for (const [event, wiring] of Object.entries(node.on ?? {})) {
    /** Normalized chain for this event. */
    const chain = normalizeEventChain(wiring)
    /** Optional IntersectionObserver threshold. */
    const threshold = chain.options?.threshold
    if (
      threshold !== undefined &&
      (typeof threshold !== 'number' || threshold < 0 || threshold > 1)
    ) {
      payload.findings.push({
        level: 'error',
        path: pagePath,
        message: `node "${node.id}" › on.${event}: observer threshold must be between 0 and 1`
      })
    }
  }
  for (const child of node.children ?? []) checkDomNode(child, pagePath, payload)
}

/** Creates a configurable browser-native DOM plugin (`dom:*`) for `createPartHost`. */
export function domCodegenPlugin(options: IDomCodegenPluginOptions = {}): IPartHostPlugin {
  /** Whether strict `[0, 1]` observer threshold checking is enabled. */
  const strictThreshold = options.strictObserverThreshold ?? true
  /** Combined built-in and caller-extended definitions. */
  const definitions = [...DOM_DEFINITIONS, ...(options.extraDefinitions ?? [])]
  return definePartLibraryPlugin({
    name: 'part-dom',
    definitions,
    ...(strictThreshold
      ? {
          onCheck(payload: IPartCheckPayload) {
            for (const page of payload.project.pages) checkDomNode(page.root, page.path, payload)
          }
        }
      : {})
  })
}
