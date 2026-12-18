/**
 * Selection toolbar rows of the canvas: one button per structure action on the selected node, with
 * its test id, mark, shortcut, tooltip text, and why it is disabled; plus the overlay-preview
 * toggle when the selected node is an overlay.
 */
import { defineHelper } from '@migaia/part-host'
import { TOOLS, type ICatalog, type IToolSpec } from './canvas-tool-specs.ts'
import { keyMarks } from './key-marks.ts'

/** Classes of every toolbar button; delete adds the destructive tone. */
const TOOL_CLASS = 'h-6 px-1.5 text-[11px]'

/** Tone of the delete button. */
const DESTRUCTIVE = 'text-destructive hover:text-destructive'

/** What the toolbar knows about the selected node. */
export type IToolState = {
  readonly readOnly: boolean
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  /** True when the selected node is an overlay part. */
  readonly isOverlay: boolean
  /** True while that overlay is previewed open. */
  readonly overlayOpen: boolean
}

/** One toolbar row: `spec` with its texts in `catalog`, disabled with `reason` when not empty. */
function toolRow(spec: IToolSpec, catalog: ICatalog, reason: string, pressed = false) {
  /** Shortcut of the action; empty when it has none. */
  const keys = (keyMarks.node as Readonly<Record<string, string>>)[spec.action] ?? ''
  return {
    key: spec.action,
    action: spec.action,
    testId: spec.testId,
    mark: spec.mark,
    keys,
    hasKeys: keys !== '',
    label: catalog[spec.name],
    description: catalog[spec.description],
    disabled: reason !== '',
    reason,
    hasReason: reason !== '',
    pressed,
    ariaPressed: spec.action === TOOLS.overlay.action ? pressed : undefined,
    variant: pressed ? 'secondary' : 'ghost',
    className: spec.action === TOOLS.remove.action ? `${TOOL_CLASS} ${DESTRUCTIVE}` : TOOL_CLASS
  }
}

/** Toolbar rows for the selected node in `state`. */
export function toolRows(state: IToolState, catalog: ICatalog) {
  /** Reason every mutation is locked, else empty. */
  const locked = state.readOnly ? catalog.readOnlyHint : ''
  /** Rows before the overlay toggle and delete. */
  const rows = [
    toolRow(TOOLS.moveUp, catalog, locked || (state.canMoveUp ? '' : catalog.alreadyFirstSibling)),
    toolRow(
      TOOLS.moveDown,
      catalog,
      locked || (state.canMoveDown ? '' : catalog.alreadyLastSibling)
    ),
    toolRow(TOOLS.duplicate, catalog, locked),
    toolRow(TOOLS.wrap, catalog, locked)
  ]
  if (state.isOverlay) rows.push(toolRow(TOOLS.overlay, catalog, '', state.overlayOpen))
  rows.push(toolRow(TOOLS.remove, catalog, locked))
  return rows
}

export default defineHelper({})
