/**
 * Extended type-only domain definitions for Studio editors (palette origin groups, layer extras,
 * structure ops, unit config editor, and local presets).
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

/**
 * One collapsible scope tier rendered inside `studio:palette-group` (`Project`, `Workspace`, `Org`,
 * `Platform`).
 */
export type IPaletteScopeTier = {
  readonly key: string
  readonly testId?: string
  readonly scopeTitle: string
  readonly emptyLabel?: string
  readonly defaultOpen?: boolean
  readonly groups: readonly IPaletteGroup[]
}

/**
 * Derived inspector view model for the selected node's
 * `motion`/`hooks`/`form`/`when`/`template`/chain-`when` layers.
 */
export type INodeExtrasView = {
  readonly nodeId: string
  readonly motionJson: string
  readonly hooksJson: string
  readonly formModel: string
  readonly formEngine: string
  readonly formDiscriminator: string
  readonly formLeavePrompt: string
  readonly whenJson: string
  readonly templateRowsJson: string
  readonly templateItemKey: string
  readonly templateRowSubscribe: boolean
  readonly templateVirtualItemHeight: string
  readonly templateVirtualOverscan: string
  readonly templateVirtualHeight: string
  readonly chainWhenEvent: string
  readonly chainWhenJson: string
  readonly eventNames: readonly string[]
  readonly modelIds: readonly string[]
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

/** Derived toolbar state for `StudioStructureToolbar`. */
export type IStructureToolbarView = {
  readonly nodeId: string
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly canCopy: boolean
  readonly canWrap: boolean
  readonly multiSelectMode: boolean
  readonly selectedIds: readonly string[]
  readonly selectedCount: number
}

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

/** All 9 versioned block keys supported by local project presets. */
export type IPresetBlockKey =
  | 'shadcn'
  | 'tailwind'
  | 'vite'
  | 'tsconfig'
  | 'oxc'
  | 'packageManager'
  | 'packageJson'
  | 'git'
  | 'partConfig'

/** One versioned configuration block inside an `IPresetSpec`. */
export type IPresetBlock = {
  readonly version: string
  readonly [key: string]: unknown
}

/** Local project preset specification (`project/platform/presets/*.preset.json`). */
export type IPresetSpec = {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly version: string
  readonly blocks: Readonly<Record<IPresetBlockKey, IPresetBlock>>
}

/** One rendered file entry shown in `StudioPresetPreview`. */
export type IPresetRenderedFile = {
  readonly path: string
  readonly block: string
  readonly content: string
}

/** Summary entry returned by preset listing endpoints. */
export type IPresetSummary = {
  readonly id: string
  readonly name: string
  readonly version?: string
  readonly description?: string
}

/** One recent agent activity item received over Vite HMR. */
export type IAgentActivityItem = {
  readonly type: 'read' | 'edit' | 'check' | 'impact'
  readonly tool: string
  readonly addresses: readonly string[]
  readonly detail?: string
  readonly ts: number
}
