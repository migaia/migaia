/**
 * `@migaia/part-plugin-devtools/codegen`: Configurable dev-only `@migaia/part-host/sdk` plugin.
 * Hooks into the `emit` named pipeline: emits `devmap.json` ONLY when `options.dev === true` and
 * `enabled !== false`. Production builds emit ZERO devtools files or references.
 */
import {
  definePartLibraryPlugin,
  type ICodegenPageNode,
  type IPartEmitPayload,
  type IPartHostPlugin
} from '@migaia/part-host/sdk'

/** Options accepted by `devtoolsCodegenPlugin(options)`. */
export type IDevtoolsCodegenPluginOptions = {
  /** Emitted devmap filename relative to `outDir` (default: `'devmap.json'`). */
  readonly filename?: string
  /** Enables devmap emission during dev builds (default: `true`). */
  readonly enabled?: boolean
}

/** One entry in the emitted `devmap.json`. */
export type IDevMapEntry = {
  readonly nodeId: string
  readonly pageId: string
  readonly pagePath: string
  readonly partId: string
  readonly generatedFile: string
}

/** Recursively collects devmap entries for a page tree. */
function collectDevEntries(
  node: ICodegenPageNode,
  pageId: string,
  pagePath: string,
  generatedFile: string,
  out: IDevMapEntry[]
): void {
  out.push({ nodeId: node.id, pageId, pagePath, partId: node.part, generatedFile })
  for (const child of node.children ?? [])
    collectDevEntries(child, pageId, pagePath, generatedFile, out)
}

/** Creates a configurable dev-only devtools plugin for `createPartHost`. */
export function devtoolsCodegenPlugin(
  options: IDevtoolsCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Emitted filename relative to `outDir`. */
  const filename = options.filename ?? 'devmap.json'
  /** Whether devmap emission is active in dev mode. */
  const enabled = options.enabled ?? true
  return definePartLibraryPlugin({
    name: 'part-devtools',
    definitions: [],
    onEmit(payload: IPartEmitPayload) {
      if (!enabled || !payload.options.dev) return
      /** Collected node-to-source entries across all pages. */
      const entries: IDevMapEntry[] = []
      for (const page of payload.project.pages) {
        collectDevEntries(page.root, page.id, page.path, `pages/${page.id}.tsx`, entries)
      }
      payload.files.set(
        `${payload.options.outDir}/${filename}`,
        `${JSON.stringify({ project: `${payload.project.info.org}/${payload.project.info.project}`, entries }, null, 2)}\n`
      )
    }
  })
}
