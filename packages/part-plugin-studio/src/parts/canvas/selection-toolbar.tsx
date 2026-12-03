/**
 * On-canvas selection action toolbar (`[data-testid="canvas-selection-toolbar"]`): Move Up, Move
 * Down, Duplicate, Wrap as Fragment, and Delete — each with `data-action`, `aria-label`, shortcut,
 * and 300ms shadcn Tooltip (including disabled explanations).
 */
import { useState, type ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { FragmentSaveDialog } from '../../studio-helpers/fragment-save-dialog.tsx'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { IStructureAction } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `CanvasSelectionToolbar`. */
export type ICanvasSelectionToolbarProps = {
  /** Active studio message catalog. */
  readonly msg: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  /** Whether the project is read-only. */
  readonly readOnly: boolean
  /** Whether the selected node can move up among its siblings. */
  readonly canMoveUp: boolean
  /** Whether the selected node can move down among its siblings. */
  readonly canMoveDown: boolean
  /** Whether the selected non-root node can be mutated. */
  readonly canMutate: boolean
  /** Dispatches a structure mutation (`move`, `copy`, `wrap-fragment`). */
  readonly onStructureAction?: (action: IStructureAction) => void
  /** Deletes the currently selected node. */
  readonly onRemoveNode?: () => void
  /** Open-preview toggle of a selected overlay; absent when the selection is not an overlay. */
  readonly overlayPreview?: {
    /** True while the overlay is previewed open. */
    readonly pressed: boolean
    /** Opens or closes the overlay in the preview. */
    readonly onToggle: () => void
  }
}

/** Floating action strip rendered in the canvas frame header when a non-root node is selected. */
export function CanvasSelectionToolbar(props: ICanvasSelectionToolbarProps): ReactElement {
  const { msg, readOnly, canMoveUp, canMoveDown, canMutate } = props
  const roReason = msg.readOnlyHint
  const [saving, setSaving] = useState(false)

  return (
    <div
      data-testid="canvas-selection-toolbar"
      className="relative ml-auto flex items-center gap-0.5 rounded border border-border bg-popover px-0.5"
    >
      <StudioTip
        name={msg.moveUp}
        description={msg.moveUpDesc}
        shortcut="⌥↑"
        disabledReason={readOnly ? roReason : !canMoveUp ? msg.alreadyFirstSibling : undefined}
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-action="move-up"
          data-testid="btn-node-move"
          disabled={readOnly || !canMoveUp}
          aria-label={msg.moveUp}
          className="h-6 px-1.5 text-[11px]"
          onClick={() => props.onStructureAction?.({ op: 'move', delta: -1 })}
        >
          ↑
        </Button>
      </StudioTip>
      <StudioTip
        name={msg.moveDown}
        description={msg.moveDownDesc}
        shortcut="⌥↓"
        disabledReason={readOnly ? roReason : !canMoveDown ? msg.alreadyLastSibling : undefined}
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-action="move-down"
          data-testid="btn-node-move-down"
          disabled={readOnly || !canMoveDown}
          aria-label={msg.moveDown}
          className="h-6 px-1.5 text-[11px]"
          onClick={() => props.onStructureAction?.({ op: 'move', delta: 1 })}
        >
          ↓
        </Button>
      </StudioTip>
      <StudioTip
        name={msg.duplicate}
        description={msg.duplicateDesc}
        shortcut="⌘D"
        disabledReason={readOnly ? roReason : !canMutate ? msg.rootCannotDuplicate : undefined}
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-action="duplicate"
          data-testid="btn-node-copy"
          disabled={readOnly || !canMutate}
          aria-label={msg.duplicate}
          className="h-6 px-1.5 text-[11px]"
          onClick={() => props.onStructureAction?.({ op: 'copy' })}
        >
          ⧉
        </Button>
      </StudioTip>
      <StudioTip
        name={msg.wrapAsFragment}
        description={msg.wrapFragmentDesc}
        shortcut="⌘G"
        disabledReason={readOnly ? roReason : !canMutate ? msg.rootCannotWrap : undefined}
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-action="wrap-fragment"
          data-testid="btn-node-wrap-fragment"
          disabled={readOnly || !canMutate}
          aria-label={msg.wrapAsFragment}
          aria-expanded={saving}
          className="h-6 px-1.5 text-[11px]"
          onClick={() => setSaving(!saving)}
        >
          ▢
        </Button>
      </StudioTip>
      {props.overlayPreview !== undefined ? (
        <StudioTip name={msg.overlayPreview} description={msg.overlayPreviewDesc}>
          <Button
            type="button"
            size="sm"
            variant={props.overlayPreview.pressed ? 'secondary' : 'ghost'}
            data-action="overlay-preview"
            aria-pressed={props.overlayPreview.pressed}
            aria-label={msg.overlayPreview}
            className="h-6 px-1.5 text-[11px]"
            onClick={props.overlayPreview.onToggle}
          >
            ◫
          </Button>
        </StudioTip>
      ) : null}
      <StudioTip
        name={msg.deleteNode}
        description={msg.deleteNodeDesc}
        shortcut="⌫"
        disabledReason={readOnly ? roReason : !canMutate ? msg.rootCannotDelete : undefined}
      >
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-action="delete"
          data-testid="btn-node-delete"
          disabled={!canMutate}
          aria-label={msg.deleteNode}
          className="h-6 px-1.5 text-[11px] text-destructive hover:text-destructive"
          onClick={() => props.onRemoveNode?.()}
        >
          ×
        </Button>
      </StudioTip>
      {saving && !readOnly ? (
        <FragmentSaveDialog
          msg={msg}
          onCancel={() => setSaving(false)}
          onConfirm={(fragmentId, title) => {
            setSaving(false)
            props.onStructureAction?.({ op: 'save-fragment', fragmentId, title })
          }}
        />
      ) : null}
    </div>
  )
}
