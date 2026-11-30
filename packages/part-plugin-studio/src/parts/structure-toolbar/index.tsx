/**
 * Node structure operations toolbar (`studio:structure-toolbar`): Move Up/Down, Copy/Duplicate,
 * Wrap in Fragment, and Multi-Select batch actions.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IStructureAction, IStructureToolbarView } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `StudioStructureToolbar`. */
type IStructureToolbarProps = {
  readonly view?: IStructureToolbarView
  readonly locale?: 'en' | 'zh'
  readonly onAction?: (action: IStructureAction) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioStructureToolbar',
  props: {
    view: 'object',
    locale: 'string'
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
  const catalog = studioMessages[props.locale ?? 'en'] ?? studioMessages.en

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="structure-toolbar"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="default"
          variant="outline"
          data-testid="btn-node-move"
          disabled={!view.canMoveUp}
          onClick={() => props.onAction?.({ op: 'move', delta: -1 })}
        >
          {catalog.moveUp}
        </Button>
        <Button
          size="default"
          variant="outline"
          data-testid="btn-node-move-down"
          disabled={!view.canMoveDown}
          onClick={() => props.onAction?.({ op: 'move', delta: 1 })}
        >
          {catalog.moveDown}
        </Button>
        <Button
          size="default"
          variant="outline"
          data-testid="btn-node-copy"
          disabled={!view.canCopy}
          onClick={() => props.onAction?.({ op: 'copy' })}
        >
          {catalog.duplicate}
        </Button>
        <Button
          size="default"
          variant="outline"
          data-testid="btn-node-wrap-fragment"
          disabled={!view.canWrap}
          onClick={() => props.onAction?.({ op: 'wrap-fragment', wrapperPart: 'shadcn:stack' })}
        >
          {catalog.wrapFragment}
        </Button>
        <Button
          size="default"
          variant={view.multiSelectMode ? 'secondary' : 'outline'}
          data-testid="btn-multi-select-toggle"
          onClick={() => props.onAction?.({ op: 'toggle-multi-select' })}
        >
          {view.multiSelectMode
            ? `${catalog.multiSelect} (${view.selectedCount})`
            : catalog.multiSelect}
        </Button>
      </div>

      {view.multiSelectMode ? (
        <div className="flex flex-col gap-2 border-t border-border pt-2">
          <div className="flex flex-wrap items-center gap-1">
            {view.selectedIds.map((id) => (
              <Badge key={id} variant="secondary" className="h-5 px-2 font-mono text-[10px]">
                {id}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="default"
              variant="outline"
              data-testid="btn-batch-move-up"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-move', delta: -1 })}
            >
              {catalog.batchUp}
            </Button>
            <Button
              size="default"
              variant="outline"
              data-testid="btn-batch-move-down"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-move', delta: 1 })}
            >
              {catalog.batchDown}
            </Button>
            <Button
              size="default"
              variant="outline"
              data-testid="btn-batch-copy"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-duplicate' })}
            >
              {catalog.batchCopy}
            </Button>
            <Button
              size="default"
              variant="destructive"
              data-testid="btn-batch-delete"
              disabled={view.selectedCount === 0}
              onClick={() => props.onAction?.({ op: 'batch-delete' })}
            >
              {catalog.batchDelete}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
