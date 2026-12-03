/**
 * Region inspector of the layout designer: cell geometry in whole cells, kind, region id, primary
 * region, delete, and the scale settings of a scale region. Every committed value becomes one
 * designer action; the node sections below it (layout, interactions, appearance, accessibility,
 * advanced) are the editor's own inspector, which edits the selected region like any node.
 */
import type { ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import type { ILayoutCell } from '../../canvas/layout-grid.ts'
import type { studioMessages } from '../../studio-helpers/messages.ts'
import { CommitInput } from './commit-input.tsx'
import {
  LayoutRegionKind,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion
} from './model.ts'

/** Kinds that generate code today; the others are listed but disabled. */
const SUPPORTED_KINDS: ReadonlySet<LayoutRegionKind> = new Set(['card', 'native', 'scale'])

/** Inspector field of one cell coordinate, shown 0-based (`x`, `y`) or as a span (`w`, `h`). */
const CELL_FIELDS = ['x', 'y', 'w', 'h'] as const

/** Props of `RegionInspector`. */
export type IRegionInspectorProps = {
  readonly region: ILayoutDesignerRegion | undefined
  readonly readOnly: boolean
  readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  readonly onAction: (action: ILayoutDesignerAction) => void
  /** Applies a cell typed into the inspector through the grid engine. */
  readonly onCell: (id: string, cell: ILayoutCell) => void
  readonly onDelete: (region: ILayoutDesignerRegion) => void
}

/** Region-specific settings above the shared node sections. */
export function RegionInspector(props: IRegionInspectorProps): ReactElement {
  const { region, t } = props
  return (
    <div
      data-testid="layout-region-inspector"
      className="flex min-w-0 flex-col gap-2 rounded-[6px] border border-border p-2"
    >
      <span className="text-[11px] font-semibold text-foreground">{t.regionInspectorTitle}</span>
      {region === undefined ? (
        <span className="text-[11px] text-muted-foreground">{t.regionNone}</span>
      ) : (
        <RegionFields {...props} region={region} />
      )}
    </div>
  )
}

/** Fields of the selected region. */
function RegionFields(props: IRegionInspectorProps & { readonly region: ILayoutDesignerRegion }) {
  const { region, t, readOnly } = props
  return (
    <>
      <div className="grid grid-cols-4 gap-1.5">
        {CELL_FIELDS.map((field) => (
          <CellFieldInput key={field} inspector={props} region={region} field={field} />
        ))}
      </div>
      <CommitInput
        testId="region-id"
        label={t.regionId}
        value={region.id}
        readOnly={readOnly}
        onCommit={(text) =>
          text.trim() !== region.id &&
          props.onAction({ type: 'rename', id: region.id, next: text.trim() })
        }
      />
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-[10px] text-muted-foreground">{t.regionKind}</span>
        <Select
          disabled={readOnly}
          value={region.kind || undefined}
          onValueChange={(kind) =>
            props.onAction({ type: 'kind', id: region.id, kind: kind as LayoutRegionKind })
          }
        >
          <SelectTrigger size="sm" data-testid="region-kind" className="h-7 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LayoutRegionKind) as LayoutRegionKind[]).map((kind) => (
              <SelectItem
                key={kind}
                value={kind}
                disabled={!SUPPORTED_KINDS.has(kind)}
                className="text-xs"
              >
                {SUPPORTED_KINDS.has(kind)
                  ? kindLabel(kind, t)
                  : `${kindLabel(kind, t)} · ${t.kindUnsupported}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={region.primary ? 'secondary' : 'outline'}
          disabled={readOnly}
          aria-pressed={region.primary}
          data-testid="region-primary"
          className="h-7 text-[11px]"
          onClick={() => !region.primary && props.onAction({ type: 'primary', id: region.id })}
        >
          {region.primary ? t.regionIsPrimary : t.regionPrimary}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={readOnly}
          data-testid="region-delete"
          className="h-7 text-[11px] text-destructive"
          onClick={() => props.onDelete(region)}
        >
          {t.regionDelete}
        </Button>
      </div>
      {region.kind === LayoutRegionKind.scale ? <ScaleFields {...props} region={region} /> : null}
    </>
  )
}

/** Axis and minimum size of a scale region (typed props of the region part). */
function ScaleFields(props: IRegionInspectorProps & { readonly region: ILayoutDesignerRegion }) {
  const { region, t, readOnly } = props
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-border/60 pt-2">
      <span className="text-[10px] text-muted-foreground">{t.scaleAxis}</span>
      <div className="flex gap-1.5" role="group" aria-label={t.scaleAxis}>
        {(['x', 'y'] as const).map((axis) => (
          <ScaleAxisButton key={axis} inspector={props} region={region} axis={axis} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <CommitInput
          testId="scale-min-width"
          label={t.scaleMinWidth}
          type="number"
          value={region.minWidth}
          readOnly={readOnly}
          onCommit={(text) =>
            props.onAction({ type: 'scale', id: region.id, minWidth: pxOrNull(text) })
          }
        />
        <CommitInput
          testId="scale-min-height"
          label={t.scaleMinHeight}
          type="number"
          value={region.minHeight}
          readOnly={readOnly}
          onCommit={(text) =>
            props.onAction({ type: 'scale', id: region.id, minHeight: pxOrNull(text) })
          }
        />
      </div>
    </div>
  )
}

/** Whole px from a typed value, or `null` to remove the setting. */
function pxOrNull(text: string): number | null {
  /** Parsed number. */
  const value = Number(text)
  return text.trim() === '' || !Number.isFinite(value) ? null : Math.max(0, Math.round(value))
}

/** Value of one inspector cell field: 0-based column and row, spans as they are. */
function cellField(cell: ILayoutCell, field: (typeof CELL_FIELDS)[number]): number {
  if (field === 'x') return cell.colStart - 1
  if (field === 'y') return cell.rowStart - 1
  if (field === 'w') return cell.colSpan
  return cell.rowSpan
}

/** Cell with one inspector field replaced by a typed value; non-numbers keep the cell. */
function withCellField(
  cell: ILayoutCell,
  field: (typeof CELL_FIELDS)[number],
  text: string
): ILayoutCell {
  /** Typed whole number. */
  const value = Math.round(Number(text))
  if (text.trim() === '' || !Number.isFinite(value)) return cell
  if (field === 'x') return { ...cell, colStart: value + 1 }
  if (field === 'y') return { ...cell, rowStart: value + 1 }
  if (field === 'w') return { ...cell, colSpan: value }
  return { ...cell, rowSpan: value }
}

/** Label of one cell field. */
function cellFieldLabel(
  field: (typeof CELL_FIELDS)[number],
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (field === 'x') return t.regionX
  if (field === 'y') return t.regionY
  if (field === 'w') return t.regionW
  return t.regionH
}

/** Localized name of a region kind. */
export function kindLabel(
  kind: LayoutRegionKind,
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (kind === LayoutRegionKind.card) return t.kindCard
  if (kind === LayoutRegionKind.native) return t.kindNative
  if (kind === LayoutRegionKind.scale) return t.kindScale
  if (kind === LayoutRegionKind.draggable) return t.kindDraggable
  return t.kindDragScale
}

/** Props of one cell field input of the selected region. */
type ICellFieldInputProps = {
  readonly inspector: IRegionInspectorProps
  readonly region: ILayoutDesignerRegion
  readonly field: (typeof CELL_FIELDS)[number]
}

/** Number input of one cell field; a committed value moves or resizes the region. */
function CellFieldInput(props: ICellFieldInputProps) {
  const { inspector, region, field } = props
  return (
    <CommitInput
      testId={`region-${field}`}
      label={cellFieldLabel(field, inspector.t)}
      type="number"
      value={String(cellField(region.cell, field))}
      readOnly={inspector.readOnly}
      onCommit={(text) => inspector.onCell(region.id, withCellField(region.cell, field, text))}
    />
  )
}

/** Props of one scale axis button. */
type IScaleAxisButtonProps = {
  readonly inspector: IRegionInspectorProps
  readonly region: ILayoutDesignerRegion
  readonly axis: 'x' | 'y'
}

/** Toggle button choosing the axis a scale region resizes along. */
function ScaleAxisButton(props: IScaleAxisButtonProps) {
  const { inspector, region, axis } = props
  return (
    <Button
      type="button"
      size="sm"
      variant={region.axis === axis ? 'secondary' : 'outline'}
      aria-pressed={region.axis === axis}
      disabled={inspector.readOnly}
      data-testid={`scale-axis-${axis}`}
      className="h-7 flex-1 text-[11px]"
      onClick={() => inspector.onAction({ type: 'scale', id: region.id, axis })}
    >
      {axis === 'x' ? inspector.t.scaleAxisX : inspector.t.scaleAxisY}
    </Button>
  )
}
