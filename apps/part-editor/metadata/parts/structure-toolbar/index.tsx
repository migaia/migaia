/**
 * Node structure operations toolbar (`studio:structure-toolbar`): Move Up/Down, Copy/Duplicate,
 * Wrap in Fragment, and Multi-Select batch actions.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IStructureAction, IStructureToolbarView } from '../../types-ext.ts'

/** Props accepted by `StudioStructureToolbar`. */
type IStructureToolbarProps = {
  readonly view?: IStructureToolbarView
  readonly onAction?: (action: IStructureAction) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioStructureToolbar',
  props: {
    view: 'object'
  },
  events: ['action'],
  eventPayloads: { action: 'studio-action' }
})

/**
 * Compact action bar for node reordering, duplication, fragment wrapping, and multi-select batch
 * edits.
 */
export function StudioStructureToolbar(props: IStructureToolbarProps) {
  /** Derived structure enablement and multi-select state. */
  const view = props.view
  if (!view || !view.nodeId) return null

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="structure-toolbar"
      className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2 text-xs"
    >
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="xs"
          variant="outline"
          data-testid="btn-node-move"
          disabled={!view.canMoveUp}
          onClick={() => props.onAction?.({ op: 'move', delta: -1 })}
        >
          Move Up
        </Button>
        <Button
          size="xs"
          variant="outline"
          data-testid="btn-node-move-down"
          disabled={!view.canMoveDown}
          onClick={() => props.onAction?.({ op: 'move', delta: 1 })}
        >
          Move Down
        </Button>
        <Button
          size="xs"
          variant="outline"
          data-testid="btn-node-copy"
          disabled={!view.canCopy}
          onClick={() => props.onAction?.({ op: 'copy' })}
        >
          Duplicate
        </Button>
        <Button
          size="xs"
          variant="outline"
          data-testid="btn-node-wrap-fragment"
          disabled={!view.canWrap}
          onClick={() => props.onAction?.({ op: 'wrap-fragment', wrapperPart: 'shadcn:stack' })}
        >
          Wrap Fragment
        </Button>
        <Button
          size="xs"
          variant={view.multiSelectMode ? 'default' : 'secondary'}
          data-testid="btn-multi-select-toggle"
          onClick={() => props.onAction?.({ op: 'toggle-multi-select' })}
        >
          {view.multiSelectMode ? `Multi (${view.selectedCount})` : 'Multi-Select'}
        </Button>
      </div>

      {view.multiSelectMode ? (
        <div className="flex flex-col gap-1.5 border-t border-border pt-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {view.selectedIds.map((id) => (
              <Badge key={id} variant="secondary" className="h-4 px-1.5 font-mono text-[10px]">
                {id}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="xs"
              variant="outline"
              data-testid="btn-batch-move-up"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-move', delta: -1 })}
            >
              Batch Up
            </Button>
            <Button
              size="xs"
              variant="outline"
              data-testid="btn-batch-move-down"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-move', delta: 1 })}
            >
              Batch Down
            </Button>
            <Button
              size="xs"
              variant="outline"
              data-testid="btn-batch-copy"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-duplicate' })}
            >
              Batch Copy
            </Button>
            <Button
              size="xs"
              variant="destructive"
              data-testid="btn-batch-delete"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-delete' })}
            >
              Batch Delete
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
