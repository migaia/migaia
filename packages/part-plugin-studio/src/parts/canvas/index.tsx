/**
 * Studio preview canvas (`studio:canvas`): renders a centered device frame (`1280` / `768` /
 * `390`), pixel rulers, selection path breadcrumbs, on-canvas selection toolbar
 * (Move/Duplicate/Wrap/Delete with tooltips & shortcuts), sibling insertion handle, dot-grid, and
 * `data-testid="drop-overlay"`.
 */
import { useEffect } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsDotGrid, GraphicsPulse } from '@migaia/part-plugin-graphics'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import { GRID } from '../../studio-helpers/tree.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext, INode } from '../../studio-helpers/types.ts'
import type { IStructureAction } from '../../studio-helpers/types-ext.ts'
import { OverlayBox } from './overlay-box.tsx'

/** Device viewport pixel widths keyed by device preset. */
const DEVICE_WIDTH_PX: Readonly<Record<string, number>> = {
  desktop: 1280,
  tablet: 768,
  mobile: 390
}

/** Fixed horizontal ruler ticks (compile-time constant list). */
const RULER_TICKS = [0, 160, 320, 480, 640, 800, 960, 1120] as const

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = {
  readonly src?: string
  readonly targetUrl?: string
  readonly frameKey?: number
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly waitingLabel?: string
  readonly overlay?: ICanvasOverlayApi
  readonly onStructureAction?: (action: IStructureAction) => void
  readonly onRemoveNode?: () => void
} & ICanvasOverlayContext &
  IRootProps

/** Iteratively computes the breadcrumb path from `root` to `targetId` in O(N). */
function computeSelectionPath(root: INode | undefined, targetId: string | undefined): INode[] {
  if (!root || !targetId) return []
  const stack: { readonly node: INode; readonly path: INode[] }[] = [{ node: root, path: [root] }]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current.node.id === targetId) return current.path
    const children = current.node.children ?? []
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i]
      if (child) stack.push({ node: child, path: [...current.path, child] })
    }
  }
  return []
}

/** True when the current page URL has `?preview=1` (prevents nested self-hosting iframe loops). */
function isNestedPreview(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('preview') === '1'
}

/** True when `src` resolves to the editor's own shell URL (prevents embedding studio inside itself). */
function isSelfDocumentUrl(src: string | undefined): boolean {
  if (!src || src.trim() === '') return true
  if (typeof window === 'undefined') return false
  try {
    const target = new URL(src, window.location.href)
    if (target.searchParams.get('preview') === '1') return false
    return target.origin === window.location.origin && target.pathname === window.location.pathname
  } catch {
    return true
  }
}

export default definePart({
  examples: [{ src: 'canvas' }],
  library: 'studio',
  component: 'StudioCanvas',
  props: {
    src: 'string',
    frameKey: 'number',
    selectMode: 'boolean',
    showGrid: 'boolean',
    deviceWidth: 'string',
    locale: 'string',
    readOnly: 'boolean',
    waitingLabel: 'string',
    dragPart: 'string',
    selected: 'string',
    hovered: 'string',
    page: 'object',
    units: 'array',
    overlay: 'object'
  },
  events: ['select', 'hover', 'dropPart', 'moveFree', 'paint', 'structureAction', 'removeNode'],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    moveFree: 'studio-action',
    paint: 'studio-action',
    structureAction: 'studio-action',
    removeNode: 'studio-action'
  }
})

/** Preview canvas with device frame, rulers, selection breadcrumbs, and on-canvas action toolbar. */
export function StudioCanvas(props: IStudioCanvasProps) {
  const {
    overlay,
    selected,
    hovered,
    page,
    units,
    dragPart,
    onSelect,
    onHover,
    onDropPart,
    onMoveFree,
    onPaint
  } = props

  useEffect(() => {
    overlay?.sync({
      selected,
      hovered,
      page,
      units,
      dragPart,
      onSelect,
      onHover,
      onDropPart,
      onMoveFree,
      onPaint
    })
  }, [
    overlay,
    selected,
    hovered,
    page,
    units,
    dragPart,
    onSelect,
    onHover,
    onDropPart,
    onMoveFree,
    onPaint
  ])

  if (isNestedPreview()) {
    return (
      <main
        {...(props.attrs as object)}
        style={props.style}
        className="flex items-center justify-center bg-muted/40 p-6 text-center text-xs text-muted-foreground"
      >
        <div className="rounded-lg border border-dashed border-border bg-background px-6 py-8">
          <div className="font-semibold text-foreground">Studio Canvas (Self-Hosted Preview)</div>
          <div className="mt-1 font-mono text-[11px]">
            Nested preview iframe paused to prevent recursion
          </div>
        </div>
      </main>
    )
  }

  const isZh = props.locale === 'zh'
  const highlights = overlay?.highlights ?? {}
  const dropHint = overlay?.dropHint
  const guides = overlay?.guides ?? []
  const resolvedSrc = props.src ?? props.targetUrl
  const showOverlay = Boolean(props.selectMode || dragPart)
  const previewBlocked = isSelfDocumentUrl(resolvedSrc)
  const deviceKey = props.deviceWidth ?? 'desktop'
  const framePx = DEVICE_WIDTH_PX[deviceKey] ?? 1280
  const breadcrumbs = computeSelectionPath(page?.root, selected)
  const readOnly = Boolean(props.readOnly)
  const readOnlyReason = isZh
    ? '只读示例项目 — 复制到自己的工作空间后可编辑'
    : 'Read-only demo project — copy to your workspace to edit'
  const canMutateSelected = Boolean(!readOnly && selected && page?.root.id !== selected)
  const selectedBox = highlights.selected?.box
  const toolbarTop = selectedBox
    ? selectedBox.top >= 44
      ? selectedBox.top - 36
      : selectedBox.top + selectedBox.height + 8
    : 8

  return (
    <main
      {...(props.attrs as object)}
      style={props.style}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/35"
    >
      {/* Top pixel ruler strip */}
      <div
        data-testid="canvas-rulers"
        aria-hidden="true"
        className="flex h-5 shrink-0 items-center justify-between overflow-hidden border-b border-border/70 bg-sidebar/70 px-6 font-mono text-[9px] text-muted-foreground/75 select-none"
      >
        {RULER_TICKS.map((tick) => (
          <span key={tick} className="shrink-0">
            {tick}
          </span>
        ))}
      </div>

      {readOnly ? (
        <div
          role="status"
          data-testid="editor-readonly-banner"
          className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
        >
          <span>{readOnlyReason}</span>
        </div>
      ) : null}

      {/* Centered device frame stage */}
      <div className="relative flex min-h-0 flex-1 items-stretch justify-center overflow-auto p-3">
        <div
          data-testid="canvas-device-frame"
          data-device-width={deviceKey}
          style={{ maxWidth: deviceKey === 'desktop' ? '100%' : `${framePx}px` }}
          className="relative flex min-h-0 w-full flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm"
        >
          <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-border bg-muted/50 px-3 text-[11px] text-muted-foreground">
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="ml-2 truncate font-mono">
              {(page as { readonly route?: string } | undefined)?.route ??
                (page?.id ? `/${page.id}` : '/')}{' '}
              · {framePx}px
            </span>
          </div>

          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {previewBlocked ? (
              <div
                data-testid="preview-placeholder"
                className="flex h-full w-full items-center justify-center bg-background p-6 text-center text-xs text-muted-foreground"
              >
                <div className="rounded-lg border border-dashed border-border bg-card px-6 py-8">
                  <div className="font-medium text-foreground">{props.waitingLabel ?? ''}</div>
                </div>
              </div>
            ) : (
              <iframe
                key={`${resolvedSrc}-${props.frameKey ?? 0}`}
                ref={overlay?.iframeRef}
                src={resolvedSrc}
                title="Live preview"
                onLoad={overlay?.onIframeLoad}
                className="h-full w-full border-0 bg-background"
              />
            )}
            {props.showGrid ? (
              <div className="pointer-events-none absolute inset-0 opacity-35">
                <GraphicsDotGrid
                  snapStep={GRID}
                  width={1200}
                  height={860}
                  testId="editor-dot-grid"
                />
              </div>
            ) : null}
            {(props.frameKey ?? 0) > 0 ? (
              <div className="pointer-events-none absolute inset-0 z-15">
                <GraphicsPulse
                  trigger={props.frameKey}
                  width={1200}
                  height={860}
                  testId="editor-preview-pulse"
                />
              </div>
            ) : null}
            {highlights.hovered ? (
              <OverlayBox
                highlightKind="hover"
                box={highlights.hovered.box}
                label={`${highlights.hovered.id} · ${highlights.hovered.part}`}
                frameClass="z-20 border border-dashed border-primary/70 bg-primary/5"
                tagClass="bg-card text-foreground border border-border"
              />
            ) : null}
            {highlights.selected && highlights.selected.id !== page?.root.id ? (
              <>
                <OverlayBox
                  highlightKind="select"
                  box={highlights.selected.box}
                  label={`${highlights.selected.id} · ${highlights.selected.part}`}
                  frameClass="z-20 border-[1.5px] border-primary bg-primary/5"
                  tagClass="bg-primary text-primary-foreground"
                />
                <div
                  data-testid="canvas-selection-toolbar"
                  style={{
                    left: Math.max(8, highlights.selected.box.left),
                    top: toolbarTop
                  }}
                  className="absolute z-30 flex items-center gap-0.5 rounded-md border border-border bg-popover p-0.5 shadow-md"
                >
                  <StudioTip
                    name={isZh ? '上移节点' : 'Move Up'}
                    description={isZh ? '在同级中向前移动' : 'Move node earlier among siblings'}
                    shortcut="⌥↑"
                    disabledReason={readOnly ? readOnlyReason : undefined}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={readOnly}
                      aria-label={isZh ? '上移节点' : 'Move Up'}
                      className="h-6 px-1.5 text-[11px]"
                      onClick={() => props.onStructureAction?.({ op: 'move', delta: -1 })}
                    >
                      ↑
                    </Button>
                  </StudioTip>
                  <StudioTip
                    name={isZh ? '下移节点' : 'Move Down'}
                    description={isZh ? '在同级中向后移动' : 'Move node later among siblings'}
                    shortcut="⌥↓"
                    disabledReason={readOnly ? readOnlyReason : undefined}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={readOnly}
                      aria-label={isZh ? '下移节点' : 'Move Down'}
                      className="h-6 px-1.5 text-[11px]"
                      onClick={() => props.onStructureAction?.({ op: 'move', delta: 1 })}
                    >
                      ↓
                    </Button>
                  </StudioTip>
                  <StudioTip
                    name={isZh ? '复制节点' : 'Duplicate'}
                    description={isZh ? '克隆当前节点为相邻兄弟' : 'Duplicate selected node'}
                    shortcut="⌘D"
                    disabledReason={readOnly ? readOnlyReason : undefined}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={readOnly}
                      aria-label={isZh ? '复制节点' : 'Duplicate'}
                      className="h-6 px-1.5 text-[11px]"
                      onClick={() => props.onStructureAction?.({ op: 'copy' })}
                    >
                      ⧉
                    </Button>
                  </StudioTip>
                  <StudioTip
                    name={isZh ? '包裹片段' : 'Wrap in Fragment'}
                    description={
                      isZh ? '用容器片段包裹当前节点' : 'Wrap node in a reusable fragment'
                    }
                    shortcut="⌘G"
                    disabledReason={readOnly ? readOnlyReason : undefined}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={readOnly}
                      aria-label={isZh ? '包裹片段' : 'Wrap'}
                      className="h-6 px-1.5 text-[11px]"
                      onClick={() =>
                        props.onStructureAction?.({
                          op: 'wrap-fragment',
                          wrapperPart: 'shadcn:stack'
                        })
                      }
                    >
                      ▢
                    </Button>
                  </StudioTip>
                  <StudioTip
                    name={isZh ? '删除节点' : 'Delete'}
                    description={isZh ? '从当前页面移除该节点' : 'Remove selected node from page'}
                    shortcut="⌫"
                    disabledReason={
                      readOnly
                        ? readOnlyReason
                        : !canMutateSelected
                          ? isZh
                            ? '根节点不可删除'
                            : 'Root node cannot be deleted'
                          : undefined
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!canMutateSelected}
                      aria-label={isZh ? '删除节点' : 'Delete'}
                      className="h-6 px-1.5 text-[11px] text-destructive hover:text-destructive"
                      onClick={() => props.onRemoveNode?.()}
                    >
                      ×
                    </Button>
                  </StudioTip>
                </div>
                <div
                  data-testid="canvas-insert-handle"
                  style={{
                    left: highlights.selected.box.left + highlights.selected.box.width / 2 - 10,
                    top: highlights.selected.box.top + highlights.selected.box.height - 10
                  }}
                  className="pointer-events-none absolute z-30 flex size-5 items-center justify-center rounded-full border border-primary bg-background font-mono text-[11px] font-bold text-primary shadow-sm"
                >
                  +
                </div>
              </>
            ) : null}
            {dropHint ? (
              <OverlayBox
                box={dropHint.box}
                label={dropHint.label}
                frameClass="z-30 border-2 border-dashed border-primary bg-primary/10"
                tagClass="bg-primary text-primary-foreground"
              />
            ) : null}
            {guides.map((g, idx) => (
              <div
                key={`g-${g.axis}-${idx}`}
                className={
                  g.axis === 'x'
                    ? 'pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-primary/70'
                    : 'pointer-events-none absolute right-0 left-0 z-30 h-px bg-primary/70'
                }
                style={g.axis === 'x' ? { left: g.at } : { top: g.at }}
              />
            ))}
            {showOverlay ? (
              <div
                data-testid="drop-overlay"
                onMouseMove={overlay?.onOverlayMove}
                onMouseLeave={overlay?.onOverlayLeave}
                onMouseDown={overlay?.onOverlayDown}
                onMouseUp={overlay?.onOverlayUp}
                onDragOver={overlay?.onDragOver}
                onDragLeave={overlay?.onDragLeave}
                onDrop={overlay?.onDrop}
                className="absolute inset-0 z-10 cursor-crosshair"
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Selection path breadcrumbs bar */}
      <div
        data-testid="canvas-breadcrumbs"
        className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto border-t border-border bg-sidebar/80 px-3 font-mono text-[11px] text-muted-foreground"
      >
        {breadcrumbs.length === 0 ? (
          <span>{page?.id ?? 'canvas'}</span>
        ) : (
          breadcrumbs.map((node, idx) => (
            <span key={node.id} className="inline-flex shrink-0 items-center gap-1">
              {idx > 0 ? <span aria-hidden="true">›</span> : null}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={`h-5 px-1.5 font-mono text-[11px] ${
                  node.id === selected ? 'bg-accent font-semibold text-foreground' : ''
                }`}
                onClick={() => onSelect?.({ id: node.id, scroll: true })}
              >
                {node.id}
              </Button>
            </span>
          ))
        )}
      </div>
    </main>
  )
}
