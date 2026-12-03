/**
 * Custom layout designer (`studio:layout-designer`). Closed, it renders its children (the editor's
 * node inspector) unchanged. Open, it shows the layout's names, grid settings (columns, region
 * count, gap snapped to the theme spacing scale), the board where regions snap to whole cells and
 * push each other out of the way, the region inspector, the saved source and the page it is applied
 * to; the node inspector moves into the designer below the region inspector, so a region is edited
 * like any node. Every change is one `action` event; the editor applies it through the shared edit
 * commands once the layout is saved.
 */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { ShadcnAlertDialog } from '@migaia/part-plugin-shadcn/parts/alert-dialog'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import type { ILayoutCell } from '../../canvas/layout-grid.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { LayoutBoard } from './board.tsx'
import { CommitInput } from './commit-input.tsx'
import {
  changedCells,
  engineOf,
  planRegionCount,
  snapGap,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion,
  type ILayoutGapStep
} from './model.ts'
import { RegionInspector } from './region-inspector.tsx'

export {
  LayoutRegionKind,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion,
  type ILayoutGapStep
} from './model.ts'

/** Select value of "no page" in the apply-to-page select. */
const NO_PAGE = '__none__'

/** One page offered by the apply-to-page select. */
export type ILayoutDesignerPageOption = {
  readonly value: string
  readonly label: string
}

/** Props accepted by `StudioLayoutDesigner`. */
export type IStudioLayoutDesignerProps = {
  readonly open?: boolean
  /** Saved layout id; absent until the layout is saved. */
  readonly layoutId?: string
  readonly nameZh?: string
  readonly nameEn?: string
  readonly columns?: number
  /** Gap in px, the value of the gap spacing token. */
  readonly gapPx?: number
  readonly rowHeightPx?: number
  readonly gapSteps?: readonly ILayoutGapStep[]
  readonly regions?: readonly ILayoutDesignerRegion[]
  readonly selected?: string
  readonly code?: string
  readonly codePath?: string
  readonly pages?: readonly ILayoutDesignerPageOption[]
  readonly appliedPageId?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly children?: ReactNode
} & IDesignerSinks &
  IRootProps

/**
 * Event handlers of the designer, one per editor effect: tree edits go to `onAction`; selection,
 * names, saving, applying and closing each have their own event.
 */
type IDesignerSinks = {
  readonly onAction?: (action: ILayoutDesignerAction) => void
  readonly onSelect?: (action: ILayoutDesignerAction) => void
  readonly onNames?: (action: ILayoutDesignerAction) => void
  readonly onSave?: (action: ILayoutDesignerAction) => void
  readonly onApply?: (action: ILayoutDesignerAction) => void
  readonly onClose?: (action: ILayoutDesignerAction) => void
}

export default definePart({
  library: 'studio',
  component: 'StudioLayoutDesigner',
  container: true,
  examples: [{ open: false }],
  editor: {
    title: { zh: '布局设计器', en: 'Layout designer' },
    description: {
      zh: '设计自定义网格布局：区块、间距、类型和应用页面',
      en: 'Designs a custom grid layout: regions, gap, kinds and the page using it'
    }
  },
  props: {
    open: 'boolean',
    layoutId: 'string',
    nameZh: 'string',
    nameEn: 'string',
    columns: 'number',
    gapPx: 'number',
    rowHeightPx: 'number',
    gapSteps: 'array',
    regions: 'array',
    selected: 'string',
    code: 'string',
    codePath: 'string',
    pages: 'array',
    appliedPageId: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['action', 'select', 'names', 'save', 'apply', 'close'],
  eventPayloads: {
    action: 'studio-action',
    select: 'studio-action',
    names: 'studio-action',
    save: 'studio-action',
    apply: 'studio-action',
    close: 'studio-action'
  }
})

/** Designer when open; otherwise the children alone. */
export function StudioLayoutDesigner(props: IStudioLayoutDesignerProps): ReactElement {
  if (props.open !== true) return <>{props.children}</>
  return <DesignerBody key={props.layoutId ?? 'new'} {...props} />
}

/** Action sink and state setters the designer helpers work on. */
type IDesignerCtx = {
  readonly sinks: IDesignerSinks
  readonly setPendingCells: (
    update: (prev: Record<string, ILayoutCell>) => Record<string, ILayoutCell>
  ) => void
  readonly setSelectedId: (id: string) => void
}

/** Confirmation asked before removing regions that hold page content. */
type IPendingRemoval =
  | { readonly kind: 'delete'; readonly id: string }
  | { readonly kind: 'count'; readonly count: number }

/** Open designer; local state holds typed names, the selection and cells not stored yet. */
function DesignerBody(props: IStudioLayoutDesignerProps): ReactElement {
  /** Active UI locale. */
  const locale = normalizeUiLocale(props.locale)
  /** Localized studio messages. */
  const t = studioMessages[locale]
  /** True when edits are disabled. */
  const readOnly = props.readOnly === true
  /** Names typed so far. */
  const [names, setNames] = useState({ zh: props.nameZh ?? '', en: props.nameEn ?? '' })
  /** Region selected on the board, shown before the editor's selection catches up. */
  const [selectedId, setSelectedId] = useState(props.selected)
  /** Cells emitted but not yet back in the props. */
  const [pendingCells, setPendingCells] = useState<Record<string, ILayoutCell>>({})
  /** Removal waiting for the user's confirmation. */
  const [pending, setPending] = useState<IPendingRemoval | undefined>(undefined)
  /** Bumped to show the snapped gap even when the stored gap does not change. */
  const [gapNonce, setGapNonce] = useState(0)
  useEffect(() => setPendingCells({}), [props.regions])
  // The editor's selection wins once it catches up, so a renamed region stays selected.
  useEffect(() => {
    if (props.selected) setSelectedId(props.selected)
  }, [props.selected])
  /** Grid column count. */
  const columns = props.columns ?? 12
  /** Regions with cells not stored yet applied. */
  const regions = withPendingCells(props.regions ?? [], pendingCells)
  /** Selected region, if it still exists. */
  const region = regions.find((r) => r.id === selectedId)
  /** State setters and the action sink the module helpers work on. */
  const ctx: IDesignerCtx = { sinks: props, setPendingCells, setSelectedId }
  return (
    <section
      {...(props.attrs as object)}
      data-testid="layout-designer"
      aria-label={t.designerTitle}
      className="fixed inset-x-3 bottom-3 top-14 z-40 flex min-h-0 gap-3 rounded-xl border border-border bg-background p-3 shadow-2xl"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">{t.designerTitle}</h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 text-[11px]"
            onClick={() => emitAction(ctx, { type: 'close' })}
          >
            {t.designerClose}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          <CommitInput
            testId="layout-name-zh"
            label={t.layoutNameZh}
            value={names.zh}
            readOnly={readOnly}
            onCommit={(zh) => commitNames(ctx, setNames, { ...names, zh })}
          />
          <CommitInput
            testId="layout-name-en"
            label={t.layoutNameEn}
            value={names.en}
            readOnly={readOnly}
            onCommit={(en) => commitNames(ctx, setNames, { ...names, en })}
          />
          <CommitInput
            testId="layout-columns"
            label={t.layoutColumns}
            type="number"
            value={String(columns)}
            readOnly={readOnly}
            onCommit={(text) => commitColumns(ctx, text)}
          />
          <CommitInput
            testId="layout-region-count"
            label={t.layoutRegionCount}
            type="number"
            value={String(regions.length)}
            readOnly={readOnly}
            onCommit={(text) => changeCount(ctx, columns, regions, Number(text), setPending)}
          />
          <CommitInput
            key={`gap-${gapNonce}`}
            testId="layout-gap"
            label={t.layoutGapPx}
            type="number"
            value={String(props.gapPx ?? 0)}
            readOnly={readOnly}
            onCommit={(text) => {
              setGapNonce((n) => n + 1)
              commitGap(ctx, props, text)
            }}
          />
        </div>
        <LayoutBoard
          regions={regions}
          geometry={{ columns, gap: props.gapPx ?? 0, rowHeight: props.rowHeightPx ?? 80 }}
          selectedId={selectedId}
          readOnly={readOnly}
          t={t}
          onSelect={(id) => selectRegion(ctx, id)}
          onCells={(cells) => emitCells(ctx, cells)}
        />
        <SavePanel {...props} t={t} readOnly={readOnly} names={names} ctx={ctx} />
      </div>
      <aside className="flex w-[340px] shrink-0 flex-col gap-3 overflow-y-auto">
        <RegionInspector
          region={region}
          readOnly={readOnly}
          t={t}
          onAction={(action) => emitAction(ctx, action)}
          onCell={(id, cell) => emitCells(ctx, placeCell(columns, regions, id, cell))}
          onDelete={(target) =>
            target.hasContent
              ? setPending({ kind: 'delete', id: target.id })
              : emitAction(ctx, removalAction(columns, regions, target.id))
          }
        />
        {props.children}
      </aside>
      <ShadcnAlertDialog
        open={pending !== undefined}
        title={pending?.kind === 'count' ? t.regionCountTitle : t.regionDeleteTitle}
        description={t.regionDeleteDesc}
        confirmLabel={t.regionDeleteMove}
        cancelLabel={t.dialogCancel}
        destructive
        onCancel={() => setPending(undefined)}
        onConfirm={() => {
          if (pending !== undefined) confirmRemoval(ctx, columns, regions, pending)
          setPending(undefined)
        }}
      />
    </section>
  )
}

/** Save button, saved source and path, and the page the layout is applied to. */
function SavePanel(
  props: IStudioLayoutDesignerProps & {
    readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
    readonly readOnly: boolean
    readonly names: { readonly zh: string; readonly en: string }
    readonly ctx: IDesignerCtx
  }
): ReactElement {
  const { t, ctx } = props
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t border-border/60 pt-3">
      <div className="flex flex-wrap items-end gap-2">
        <Button
          type="button"
          size="sm"
          disabled={props.readOnly}
          data-testid="layout-save"
          className="h-8 text-xs"
          onClick={() => emitAction(ctx, { type: 'save', zh: props.names.zh, en: props.names.en })}
        >
          {t.layoutSave}
        </Button>
        {props.layoutId === undefined ? null : (
          <label className="flex min-w-48 flex-col gap-1">
            <span className="text-[10px] text-muted-foreground">{t.layoutApplyPage}</span>
            <Select
              disabled={props.readOnly}
              value={props.appliedPageId || NO_PAGE}
              onValueChange={(value) =>
                emitAction(ctx, { type: 'apply', pageId: value === NO_PAGE ? '' : value })
              }
            >
              <SelectTrigger size="sm" data-testid="layout-apply-page" className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PAGE} className="text-xs">
                  {t.layoutApplyNone}
                </SelectItem>
                {(props.pages ?? []).map((page) => (
                  <SelectItem key={page.value} value={page.value} className="text-xs">
                    {page.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        )}
      </div>
      {props.layoutId === undefined ? null : (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">
            {t.layoutCodeTitle} ·{' '}
            <code data-testid="layout-code-path" className="font-mono">
              {props.codePath ?? ''}
            </code>
          </span>
          <pre
            data-testid="layout-code"
            className="max-h-64 overflow-auto rounded-[6px] bg-muted/50 p-2 font-mono text-[11px] leading-snug"
          >
            {props.code ?? ''}
          </pre>
        </div>
      )}
    </div>
  )
}

/** Regions with the cells emitted but not yet stored. */
function withPendingCells(
  regions: readonly ILayoutDesignerRegion[],
  pendingCells: Readonly<Record<string, ILayoutCell>>
): readonly ILayoutDesignerRegion[] {
  if (Object.keys(pendingCells).length === 0) return regions
  return regions.map((region) =>
    pendingCells[region.id] === undefined
      ? region
      : { ...region, cell: pendingCells[region.id] as ILayoutCell }
  )
}

/** Handler of the event that carries `type`; tree edits share `onAction`. */
function sinkFor(
  sinks: IDesignerSinks,
  type: ILayoutDesignerAction['type']
): ((action: ILayoutDesignerAction) => void) | undefined {
  switch (type) {
    case 'select':
      return sinks.onSelect
    case 'names':
      return sinks.onNames
    case 'save':
      return sinks.onSave
    case 'apply':
      return sinks.onApply
    case 'close':
      return sinks.onClose
    default:
      return sinks.onAction
  }
}

/** Emits one designer action on the event that carries its type. */
function emitAction(ctx: IDesignerCtx, action: ILayoutDesignerAction): void {
  sinkFor(ctx.sinks, action.type)?.(action)
}

/** Emits changed cells and shows them at once, before the editor stores them. */
function emitCells(ctx: IDesignerCtx, cells: Record<string, ILayoutCell>): void {
  if (Object.keys(cells).length === 0) return
  ctx.setPendingCells((prev) => ({ ...prev, ...cells }))
  emitAction(ctx, { type: 'cells', cells })
}

/** Selects a region on the board and in the editor's node inspector. */
function selectRegion(ctx: IDesignerCtx, id: string): void {
  ctx.setSelectedId(id)
  emitAction(ctx, { type: 'select', id })
}

/** Emits a typed column count of at least one. */
function commitColumns(ctx: IDesignerCtx, text: string): void {
  /** Typed column count. */
  const columns = Math.round(Number(text))
  if (Number.isFinite(columns) && columns >= 1) emitAction(ctx, { type: 'grid', columns })
}

/** Snaps a typed gap to the nearest theme spacing step and emits its token when it changes. */
function commitGap(ctx: IDesignerCtx, props: IStudioLayoutDesignerProps, text: string): void {
  /** Nearest theme spacing step. */
  const step = snapGap(Number(text), props.gapSteps ?? [])
  if (step !== undefined && step.px !== props.gapPx)
    emitAction(ctx, { type: 'grid', gap: step.token })
}

/** Stores typed names and emits them. */
function commitNames(
  ctx: IDesignerCtx,
  setNames: (names: { zh: string; en: string }) => void,
  names: { readonly zh: string; readonly en: string }
): void {
  setNames({ zh: names.zh, en: names.en })
  emitAction(ctx, { type: 'names', zh: names.zh, en: names.en })
}

/** Cells changed by placing region `id` at a typed cell through the grid engine. */
function placeCell(
  columns: number,
  regions: readonly ILayoutDesignerRegion[],
  id: string,
  cell: ILayoutCell
): Record<string, ILayoutCell> {
  /** Engine over the regions as shown. */
  const engine = engineOf(columns, regions)
  engine.resize(id, cell.colSpan, cell.rowSpan)
  engine.move(id, cell.colStart, cell.rowStart)
  return changedCells(regions, engine)
}

/** Removal of one region without content; the others move up into the freed rows. */
function removalAction(
  columns: number,
  regions: readonly ILayoutDesignerRegion[],
  id: string,
  moveContentTo?: string
): ILayoutDesignerAction {
  /** Engine over the regions as shown. */
  const engine = engineOf(columns, regions)
  engine.remove(id)
  return {
    type: 'remove',
    ids: [id],
    cells: changedCells(
      regions.filter((r) => r.id !== id),
      engine
    ),
    ...(moveContentTo === undefined ? {} : { moveContentTo })
  }
}

/** Applies a typed region count, or asks first when it would remove page content. */
function changeCount(
  ctx: IDesignerCtx,
  columns: number,
  regions: readonly ILayoutDesignerRegion[],
  count: number,
  setPending: (pending: IPendingRemoval) => void
): void {
  /** Planned change. */
  const plan = planRegionCount(columns, regions, count)
  if (plan.kind === 'add' || plan.kind === 'remove') emitAction(ctx, plan.action)
  else if (plan.kind === 'confirm') setPending({ kind: 'count', count })
}

/** Removes what the user confirmed, moving the page content to a remaining region. */
function confirmRemoval(
  ctx: IDesignerCtx,
  columns: number,
  regions: readonly ILayoutDesignerRegion[],
  pending: IPendingRemoval
): void {
  if (pending.kind === 'count') {
    /** Forced plan that moves the content of removed regions. */
    const plan = planRegionCount(columns, regions, pending.count, true)
    if (plan.kind === 'remove') emitAction(ctx, plan.action)
    return
  }
  /** Region that receives the content. */
  const target = regions.find((r) => r.id !== pending.id)
  if (target !== undefined) emitAction(ctx, removalAction(columns, regions, pending.id, target.id))
}
