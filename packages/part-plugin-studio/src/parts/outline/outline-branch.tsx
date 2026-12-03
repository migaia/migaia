/** Recursive outline tree branch component used by `StudioOutline`. */
import { useState, type DragEvent, type MouseEvent } from 'react'
import { normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { isSlotChild } from '../layout-designer/tree.ts'
import { lookupPart, type IPartLookup } from '../../studio-helpers/tree.ts'
import type { IColumn, INode } from '../../studio-helpers/types.ts'

/** Props for one recursive tree branch. */
export type IOutlineBranchProps = {
  readonly node: INode
  readonly depth: number
  readonly selected?: string
  readonly hovered?: string
  readonly dragPart?: string
  readonly partLookup: IPartLookup
  readonly locale?: 'en' | 'zh'
  readonly badge?: string
  readonly onSelect?: (detail: { id: string; scroll: boolean }) => void
  readonly onHover?: (id: string) => void
  readonly onDropPart?: (detail: { partId: string; parentId: string }) => void
  readonly onNodeContextMenu?: (detail: {
    readonly nodeId: string
    readonly x: number
    readonly y: number
  }) => void
}

/** Handles drag-over on any outline row (leaf drops fall back to parent container in `insert-node`). */
function onBranchDragOver(e: DragEvent<HTMLDivElement>, setOver: (v: boolean) => void): void {
  e.preventDefault()
  e.stopPropagation()
  setOver(true)
}

/**
 * Handles part drop onto any outline row (accepts `text/part`, `application/x-part-id`,
 * `text/plain`, or store `dragPart`).
 */
function onBranchDrop(
  e: DragEvent<HTMLDivElement>,
  props: IOutlineBranchProps,
  setOver: (v: boolean) => void
): void {
  e.preventDefault()
  e.stopPropagation()
  setOver(false)
  const partId =
    e.dataTransfer.getData('text/part') ||
    e.dataTransfer.getData('application/x-part-id') ||
    e.dataTransfer.getData('text/plain') ||
    props.dragPart
  if (partId) props.onDropPart?.({ partId, parentId: props.node.id })
}

/** Computes highlight Tailwind classes for an outline row matching `tianshu-reference.html`. */
function rowClassName(over: boolean, isSelected: boolean, isHovered: boolean): string {
  const base =
    'flex h-7 cursor-pointer items-center justify-between rounded px-2 text-xs transition-colors'
  if (over) return `${base} bg-primary/20 ring-1 ring-primary`
  if (isSelected) return `${base} bg-primary/15 text-foreground font-medium`
  if (isHovered) return `${base} bg-secondary text-foreground`
  return `${base} text-muted-foreground hover:bg-card hover:text-foreground`
}

/** Recursive node row + children + DataTable column template branches. */
export function OutlineBranch(props: IOutlineBranchProps) {
  /** Tracks active drag-over highlight for this outline row. */
  const [over, setOver] = useState(false)
  const { node, depth } = props
  const isSelected = props.selected === node.id
  const isHovered = props.hovered === node.id && !isSelected
  const columns = Array.isArray(node.props?.columns) ? (node.props.columns as IColumn[]) : []
  const locale = normalizeUiLocale(props.locale)
  const catalog = studioMessages[locale]
  const partDisplay = resolvePartDisplayInfo(
    {
      id: node.part,
      config: lookupPart(props.partLookup, node.part)?.config as Parameters<
        typeof resolvePartDisplayInfo
      >[0]['config']
    },
    locale
  )

  return (
    <div>
      <div
        data-outline-node={node.id}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => props.onSelect?.({ id: node.id, scroll: true })}
        onContextMenu={(e: MouseEvent<HTMLDivElement>) => {
          e.preventDefault()
          e.stopPropagation()
          props.onNodeContextMenu?.({ nodeId: node.id, x: e.clientX, y: e.clientY })
        }}
        onMouseEnter={() => props.onHover?.(node.id)}
        onMouseLeave={() => props.onHover?.('')}
        onDragOver={(e) => onBranchDragOver(e, setOver)}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => onBranchDrop(e, props, setOver)}
        className={rowClassName(over, isSelected, isHovered)}
      >
        <code className="truncate font-mono text-[11px]">{node.id}</code>
        {props.badge !== undefined ? (
          <span
            className={`ml-1 shrink-0 text-[10px] ${isSelected ? 'opacity-80' : 'text-muted-foreground'}`}
          >
            {props.badge}
          </span>
        ) : partDisplay.hasTitle ? (
          <span
            className={`ml-1 shrink-0 text-[10px] ${isSelected ? 'opacity-80' : 'text-muted-foreground'}`}
          >
            {partDisplay.label}
          </span>
        ) : (
          <code
            className={`ml-1 shrink-0 font-mono text-[10px] ${isSelected ? 'opacity-80' : 'text-muted-foreground'}`}
          >
            {partDisplay.label}
          </code>
        )}
      </div>
      {columns.map((col, idx) =>
        col.template ? (
          <OutlineBranch
            key={`tpl-${node.id}-${idx}-${col.template.id}`}
            {...props}
            node={col.template}
            depth={depth + 1}
            badge={catalog.columnTemplateBadge}
          />
        ) : null
      )}
      {(node.children ?? [])
        .filter((child) => !isSlotChild(child))
        .map((child) => (
          <OutlineBranch
            key={child.id}
            {...props}
            node={child}
            depth={depth + 1}
            badge={undefined}
          />
        ))}
    </div>
  )
}
