import type { ReactNode } from 'react'
import type { TianshuIconName } from './icons.tsx'

/** Status tone of a small circular indicator dot. */
export type ITianshuTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'accent'

/** One breadcrumb segment in the sticky header or editor top bar. */
export type ITianshuCrumb = {
  readonly id: string
  readonly label: string
  readonly href?: string
  readonly current?: boolean
  readonly onClick?: () => void
}

/** One project node inside a workspace branch of the rail tree. */
export type ITianshuRailProject = {
  readonly id: string
  readonly name: string
  readonly href?: string
  readonly active?: boolean
  readonly statusTone?: ITianshuTone
  readonly onClick?: () => void
}

/** One workspace branch in the 248px fixed rail tree. */
export type ITianshuRailWorkspace = {
  readonly id: string
  readonly name: string
  readonly href?: string
  readonly count?: number
  readonly active?: boolean
  readonly onPath?: boolean
  readonly projects?: readonly ITianshuRailProject[]
  readonly onClick?: () => void
}

/** One footer navigation link in the bottom rail navigation group. */
export type ITianshuRailNavItem = {
  readonly id: string
  readonly label: string
  readonly href?: string
  readonly active?: boolean
  readonly icon?: ReactNode
  readonly iconName?: TianshuIconName
  readonly onClick?: () => void
}

/** One KPI cell in `TianshuStatStrip`. */
export type ITianshuStatItem = {
  readonly id: string
  readonly label: string
  readonly value: string | number
  readonly detail?: string
}

/** One environment/build row inside `TianshuProjectCard`. */
export type ITianshuProjectEnvRow = {
  readonly id: string
  readonly title: string
  readonly subtitle?: string
  readonly tag: string
  readonly tone?: ITianshuTone
  readonly onClick?: () => void
}

/** One entry in `TianshuActivityTimeline`. */
export type ITianshuActivityItem = {
  readonly id: string
  readonly title: ReactNode
  readonly when: string
  readonly tone?: ITianshuTone
}

/** One step in `TianshuDeliveryPipeline`. */
export type ITianshuPipelineStep = {
  readonly id: string
  readonly title: string
  readonly subtitle: string
  readonly live?: boolean
  readonly trailing?: ReactNode
}

/** One legend entry on `TianshuMapPanel`. */
export type ITianshuMapLegendItem = {
  readonly id: string
  readonly label: string
  readonly tone: 'text' | 'surface' | 'indigo' | 'accent'
}

/** One key-value row in `TianshuInspectorSection`. */
export type ITianshuInspectorRow = {
  readonly id: string
  readonly label: string
  readonly control: ReactNode
}

/** One connected step in `TianshuEventChain`. */
export type ITianshuEventStep = {
  readonly id: string
  readonly label: string
  readonly code?: string
  readonly accent?: boolean
  readonly trailing?: ReactNode
}

/** One option inside `TianshuSegmentedControl`. */
export type ITianshuSegmentOption = {
  readonly id: string
  readonly label: string
  readonly disabled?: boolean
}

/** One segmented control group rendered inside `TianshuEditorBar`. */
export type ITianshuEditorModeGroup = {
  readonly id: string
  readonly ariaLabel?: string
  readonly value: string
  readonly items: readonly ITianshuSegmentOption[]
  readonly onChange: (id: string) => void
}

/** Sync pill displayed inside `TianshuEditorBar`. */
export type ITianshuEditorSyncStatus = {
  readonly label: string
  readonly tone?: ITianshuTone
}

/** One option inside `TianshuInspectorSelect`. */
export type ITianshuSelectOption = {
  readonly value: string
  readonly label: string
}

/** One segmented filter button inside `TianshuListPage`. */
export type ITianshuListFilter = {
  readonly id: string
  readonly label: string
}

/** Column definition for `TianshuDataTable`. */
export type ITianshuTableColumn<T> = {
  readonly id: string
  readonly header: ReactNode
  readonly field?: string
  readonly align?: 'left' | 'right'
  readonly numeric?: boolean
  readonly mono?: boolean
  /** Optional row boolean field name; when truthy, renders the cell value in code style. */
  readonly monoField?: string
  readonly muted?: boolean
  readonly bold?: boolean
  readonly tag?: boolean
  readonly render?: (row: T) => ReactNode
}

/** One selectable preset card inside `TianshuPresetCards`. */
export type ITianshuPresetCard = {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly disabled?: boolean
}

/** One tenant entry inside `TianshuTenantMenu`. */
export type ITianshuTenantMenuItem = {
  readonly id: string
  readonly name: string
  readonly avatar?: string
  readonly active?: boolean
  readonly readOnly?: boolean
  readonly readOnlyLabel?: string
  readonly onSelect: () => void
}

/** One transient confirmation toast inside `TianshuToastStack`. */
export type ITianshuToastItem = {
  readonly id: string
  readonly lead?: string
  readonly message: string
  readonly tone?: ITianshuTone
  readonly durationMs?: number
}
