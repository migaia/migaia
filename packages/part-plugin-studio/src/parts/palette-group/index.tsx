/**
 * Grouped palette container (`studio:palette-group`): renders one origin tier (`Project`,
 * `Libraries (<source>)`, or `Plugins (<source>)`) with draggable `StudioPaletteItem` chips.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IPaletteGroup } from '../../studio-helpers/types-ext.ts'
import { StudioPaletteItem } from '../palette-item/index.tsx'

/** Props accepted by `StudioPaletteGroup`. */
type IPaletteGroupProps = {
  readonly groups?: readonly IPaletteGroup[]
  readonly emptyLabel?: string
  readonly testId?: string
  readonly onDragStart?: (id: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

/** Renders one source-grouped palette subsection without nested callbacks. */
function renderSourceGroup(
  group: IPaletteGroup,
  onDragStart?: (id: string) => void,
  onDragEnd?: () => void
): ReactNode {
  return (
    <div key={group.key} data-palette-source={group.source} className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="truncate">{group.title}</span>
        <span className="font-mono text-[9px]">{group.items.length}</span>
      </div>
      <div className="flex flex-col gap-1">
        {group.items.map((item) => (
          <StudioPaletteItem
            key={item.id}
            id={item.id}
            isCell={item.isCell}
            badge={item.badge}
            materialUrl={item.materialUrl}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        ))}
      </div>
    </div>
  )
}

export default definePart({
  library: 'studio',
  component: 'StudioPaletteGroup',
  props: {
    groups: 'array',
    emptyLabel: 'string',
    testId: 'string'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: 'studio-action', dragEnd: 'studio-action' }
})

/** Renders one categorized tier of palette source groups (`Project`, `Libraries`, or `Plugins`). */
export function StudioPaletteGroup(props: IPaletteGroupProps) {
  /** Source groups belonging to this palette origin tier. */
  const groups = props.groups ?? []
  /** Optional `data-testid` attribute identifying the tier container. */
  const testAttr = props.testId ? { 'data-testid': props.testId } : undefined

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className="flex flex-col gap-2"
    >
      {groups.length === 0 ? (
        <div className="rounded border border-dashed border-border px-2 py-1 text-[10px] text-muted-foreground">
          {props.emptyLabel ?? 'None'}
        </div>
      ) : (
        groups.map((group) => renderSourceGroup(group, props.onDragStart, props.onDragEnd))
      )}
    </div>
  )
}
