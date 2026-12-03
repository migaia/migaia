import type { ReactNode } from 'react'
import type { ITianshuSegmentOption } from './types.ts'

/** One clickable relation target inside `TianshuGraphInspector` or `TianshuMaterialDetail`. */
export type ITianshuGraphRelationItem = {
  readonly id: string
  readonly label: string
  readonly edgeKind: string
  readonly nodeKind?: string
  /** When true, renders `label` in code style (used for raw ids without a localized title). */
  readonly mono?: boolean
}

/** One contract key-value summary row inside `TianshuGraphInspector` or `TianshuMaterialDetail`. */
export type ITianshuContractRow = {
  readonly id: string
  readonly label: string
  readonly value: string
}

/** Props for `TianshuGraphInspector`. */
export type ITianshuGraphInspectorProps = {
  readonly kindLabel: string
  readonly title: string
  /** When true, renders `title` in code style (used for raw ids without a localized title). */
  readonly titleMono?: boolean
  readonly address: string
  readonly copyLabel?: string
  readonly onCopyAddress?: () => void
  readonly location?: string
  readonly onOpenLocation?: () => void
  readonly description?: string
  readonly contractLabel?: string
  readonly contractRows?: readonly ITianshuContractRow[]
  readonly incomingLabel?: string
  readonly incoming?: readonly ITianshuGraphRelationItem[]
  readonly outgoingLabel?: string
  readonly outgoing?: readonly ITianshuGraphRelationItem[]
  readonly usedByLabel?: string
  readonly usedBy?: readonly ITianshuGraphRelationItem[]
  readonly depthLabel?: string
  readonly depth?: string
  readonly depthOptions?: readonly ITianshuSegmentOption[]
  readonly onDepthChange?: (depth: string) => void
  readonly onSelectNode?: (id: string) => void
  readonly openEditorLabel?: string
  readonly onOpenEditor?: () => void
  readonly pointAgentLabel?: string
  readonly onPointAgent?: () => void
  readonly closeLabel?: string
  readonly onClose?: () => void
  readonly preview?: ReactNode
  readonly className?: string
}
