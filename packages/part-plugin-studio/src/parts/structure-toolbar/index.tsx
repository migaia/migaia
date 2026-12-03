/**
 * Node structure operations toolbar (`studio:structure-toolbar`): Move Up/Down, Copy/Duplicate,
 * Wrap in Fragment, and Multi-Select batch actions — every button wrapped with `StudioTip` and
 * disabled with explanation on read-only Demo projects.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { IStructureAction, IStructureToolbarView } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `StudioStructureToolbar`. */
type IStructureToolbarProps = {
  readonly view?: IStructureToolbarView
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onAction?: (action: IStructureAction) => void
} & IRootProps

export default definePart({
  examples: [{ locale: 'en', readOnly: false }],
  library: 'studio',
  component: 'StudioStructureToolbar',
  props: {
    view: 'object',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['action'],
  eventPayloads: { action: 'studio-action' }
})

/**
 * Compact action bar for node reordering, duplication, fragment wrapping, and multi-select batch
 * edits, with tooltips & keyboard shortcuts on every button.
 */
export function StudioStructureToolbar(props: IStructureToolbarProps) {
  const view = props.view
  if (!view || !view.nodeId) return null
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const ro = props.readOnly === true
  const roReason = catalog.readOnlyHint

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="structure-toolbar"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <StudioTip
          name={catalog.moveUp}
          description={catalog.moveUpDesc}
          shortcut="⌥↑"
          disabledReason={ro ? roReason : !view.canMoveUp ? catalog.alreadyFirstSibling : undefined}
        >
          <Button
            size="default"
            variant="outline"
            data-testid="btn-node-move"
            disabled={ro || !view.canMoveUp}
            onClick={() => props.onAction?.({ op: 'move', delta: -1 })}
          >
            {catalog.moveUp}
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.moveDown}
          description={catalog.moveDownDesc}
          shortcut="⌥↓"
          disabledReason={
            ro ? roReason : !view.canMoveDown ? catalog.alreadyLastSibling : undefined
          }
        >
          <Button
            size="default"
            variant="outline"
            data-testid="btn-node-move-down"
            disabled={ro || !view.canMoveDown}
            onClick={() => props.onAction?.({ op: 'move', delta: 1 })}
          >
            {catalog.moveDown}
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.duplicate}
          description={catalog.duplicateDesc}
          shortcut="⌘D"
          disabledReason={ro ? roReason : !view.canCopy ? catalog.rootCannotDuplicate : undefined}
        >
          <Button
            size="default"
            variant="outline"
            data-testid="btn-node-copy"
            disabled={ro || !view.canCopy}
            onClick={() => props.onAction?.({ op: 'copy' })}
          >
            {catalog.duplicate}
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.wrapFragment}
          description={catalog.wrapFragmentDesc}
          shortcut="⌘G"
          disabledReason={ro ? roReason : !view.canWrap ? catalog.rootCannotWrap : undefined}
        >
          <Button
            size="default"
            variant="outline"
            data-testid="btn-node-wrap-fragment"
            disabled={ro || !view.canWrap}
            onClick={() => props.onAction?.({ op: 'wrap-fragment', wrapperPart: 'shadcn:stack' })}
          >
            {catalog.wrapFragment}
          </Button>
        </StudioTip>
        <StudioTip
          name={catalog.multiSelect}
          description={catalog.multiSelectDesc}
          shortcut="⇧"
          disabledReason={ro ? roReason : undefined}
        >
          <Button
            size="default"
            variant={view.multiSelectMode ? 'secondary' : 'outline'}
            data-testid="btn-multi-select-toggle"
            disabled={ro}
            onClick={() => props.onAction?.({ op: 'toggle-multi-select' })}
          >
            {view.multiSelectMode
              ? `${catalog.multiSelect} (${view.selectedCount})`
              : catalog.multiSelect}
          </Button>
        </StudioTip>
      </div>

      {view.multiSelectMode && !ro ? (
        <div className="flex flex-col gap-2 border-t border-border pt-2">
          <div className="flex flex-wrap items-center gap-1">
            {view.selectedIds.map((id) => (
              <Badge key={id} variant="secondary" className="h-5 px-2 font-mono text-[10px]">
                {id}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StudioTip
              name={catalog.batchUp}
              description={catalog.batchUpDesc}
              disabledReason={view.selectedCount === 0 ? catalog.selectAtLeastOne : undefined}
            >
              <Button
                size="default"
                variant="outline"
                data-testid="btn-batch-move-up"
                disabled={view.selectedCount === 0}
                onClick={() => props.onAction?.({ op: 'batch-move', delta: -1 })}
              >
                {catalog.batchUp}
              </Button>
            </StudioTip>
            <StudioTip
              name={catalog.batchDown}
              description={catalog.batchDownDesc}
              disabledReason={view.selectedCount === 0 ? catalog.selectAtLeastOne : undefined}
            >
              <Button
                size="default"
                variant="outline"
                data-testid="btn-batch-move-down"
                disabled={view.selectedCount === 0}
                onClick={() => props.onAction?.({ op: 'batch-move', delta: 1 })}
              >
                {catalog.batchDown}
              </Button>
            </StudioTip>
            <StudioTip
              name={catalog.batchCopy}
              description={catalog.batchCopyDesc}
              disabledReason={view.selectedCount === 0 ? catalog.selectAtLeastOne : undefined}
            >
              <Button
                size="default"
                variant="outline"
                data-testid="btn-batch-duplicate"
                disabled={view.selectedCount === 0}
                onClick={() => props.onAction?.({ op: 'batch-duplicate' })}
              >
                {catalog.batchCopy}
              </Button>
            </StudioTip>
            <StudioTip
              name={catalog.batchDelete}
              description={catalog.batchDeleteDesc}
              disabledReason={view.selectedCount === 0 ? catalog.selectAtLeastOne : undefined}
            >
              <Button
                size="default"
                variant="destructive"
                data-testid="btn-batch-delete"
                disabled={view.selectedCount === 0}
                onClick={() => props.onAction?.({ op: 'batch-delete' })}
              >
                {catalog.batchDelete}
              </Button>
            </StudioTip>
          </div>
        </div>
      ) : null}
    </div>
  )
}
