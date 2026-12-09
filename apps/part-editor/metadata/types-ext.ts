/**
 * Extended type-only domain definitions for Studio editors (palette origin groups, layer extras,
 * structure ops, unit config editor).
 */
import type { IPaletteItem } from './types.ts'

/**
 * Origin tier for 4-scope palette part grouping (project, workspace library, tenant library,
 * platform).
 */
export type IPaletteOrigin = 'project' | 'workspace-library' | 'tenant-library' | 'platform'

/** One project integration item returned by `GET /__part/integrations`. */
export type IProjectIntegrationItem = {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly version: string
  readonly status: 'approved' | 'deprecated' | 'blocked'
  /** Package name to version, as the catalog sends it. */
  readonly packages: Readonly<Record<string, string>>
  readonly enabled: boolean
  readonly referrers: readonly string[]
  readonly lockedVersion?: string
}

/**
 * One source-grouped bucket inside a palette tier (`Project`, `Libraries (<source>)`, `Plugins
 * (<source>)`).
 */
export type IPaletteGroup = {
  readonly key: string
  readonly origin: IPaletteOrigin
  readonly source: string
  readonly title: string
  readonly items: readonly IPaletteItem[]
}

/** Structure operation dispatched by `StudioStructureToolbar`. */
export type IStructureAction =
  | { readonly op: 'move'; readonly delta: -1 | 1 }
  | { readonly op: 'copy' }
  | { readonly op: 'wrap-fragment'; readonly wrapperPart?: string }
  /** Extracts the selection into a new named fragment (`wrap-fragment` mode `extract`). */
  | {
      readonly op: 'save-fragment'
      readonly fragmentId: string
      readonly title: { readonly zh: string; readonly en: string }
    }
  | { readonly op: 'toggle-multi-select' }
  | { readonly op: 'toggle-node-select'; readonly nodeId: string }
  | { readonly op: 'batch-delete' }
  | { readonly op: 'batch-duplicate' }
  | { readonly op: 'batch-move'; readonly delta: -1 | 1 }

/** All unit kinds editable via `StudioUnitConfigPanel`. */
export type IUnitKindEditable =
  | 'store'
  | 'derive'
  | 'resource'
  | 'effect'
  | 'errors'
  | 'context'
  | 'model'
  | 'hook'
  | 'layout'

/** Event payload emitted when saving a unit config from `StudioUnitConfigPanel`. */
export type IUnitConfigSaveDetail = {
  readonly kind: IUnitKindEditable
  readonly id: string
  readonly config: Record<string, unknown>
}
