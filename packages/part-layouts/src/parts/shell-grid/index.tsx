/**
 * Multi-region workspace shell layout part (`layout:shell-grid`): Provides `LayoutContext`, renders
 * the layout toolbar (collapse, drawer, region focus), wires `F6` / `Shift+F6` keyboard navigation,
 * and hosts `layout:region` + `layout:splitter` children.
 */
import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  createLayoutController,
  DEFAULT_MAX_SIDEBAR_WIDTH,
  DEFAULT_MIN_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutContext,
  LayoutRegionId,
  useLayoutSnapshot
} from '../../runtime.ts'

/** Props accepted by `LayoutShellGrid`. */
export type ILayoutShellGridProps = {
  readonly layoutId?: string
  readonly defaultSidebarWidth?: number
  readonly minSidebarWidth?: number
  readonly maxSidebarWidth?: number
  readonly drawerMode?: boolean
  readonly collapseLabel?: string
  readonly expandLabel?: string
  readonly openDrawerLabel?: string
  readonly closeDrawerLabel?: string
  readonly focusRegionLabel?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Merges the active `--layout-sidebar-width` CSS custom property onto user-supplied inline styles. */
function buildShellGridStyle(base: CSSProperties | undefined, sidebarWidth: number): CSSProperties {
  return {
    ...base,
    ['--layout-sidebar-width' as string]: `${sidebarWidth}px`
  }
}

/** Static region specification exposed by `layout:shell-grid` for editor grid/slot inspection. */
export type IShellGridRegionInfo = {
  readonly name: LayoutRegionId
  readonly landmark: 'banner' | 'navigation' | 'main' | 'complementary' | 'contentinfo'
  readonly label: string
  readonly resizable?: boolean
  readonly collapsible?: boolean
  readonly size: {
    readonly default: number | 'auto' | string
    readonly min?: number
    readonly max?: number
  }
}

/** Canonical regions declared by `layout:shell-grid` in display order for editors and validators. */
export const SHELL_GRID_REGIONS: readonly IShellGridRegionInfo[] = Object.freeze([
  Object.freeze({
    name: LayoutRegionId.header,
    landmark: 'banner',
    label: 'Header',
    size: Object.freeze({ default: 'auto' })
  }),
  Object.freeze({
    name: LayoutRegionId.sidebar,
    landmark: 'navigation',
    label: 'Sidebar',
    resizable: true,
    collapsible: true,
    size: Object.freeze({
      default: DEFAULT_SIDEBAR_WIDTH,
      min: DEFAULT_MIN_SIDEBAR_WIDTH,
      max: DEFAULT_MAX_SIDEBAR_WIDTH
    })
  }),
  Object.freeze({
    name: LayoutRegionId.main,
    landmark: 'main',
    label: 'Main',
    size: Object.freeze({ default: '1fr' })
  }),
  Object.freeze({
    name: LayoutRegionId.aside,
    landmark: 'complementary',
    label: 'Aside',
    collapsible: true,
    size: Object.freeze({ default: 220 })
  }),
  Object.freeze({
    name: LayoutRegionId.footer,
    landmark: 'contentinfo',
    label: 'Footer',
    size: Object.freeze({ default: 'auto' })
  })
])

export default definePart({
  examples: [
    {
      layoutId: 'workspace-shell',
      defaultSidebarWidth: 256,
      collapseLabel: { zh: '收起侧栏', en: 'Collapse Sidebar' },
      expandLabel: { zh: '展开侧栏', en: 'Expand Sidebar' },
      openDrawerLabel: { zh: '打开抽屉', en: 'Open Drawer' },
      closeDrawerLabel: { zh: '关闭抽屉', en: 'Close Drawer' },
      focusRegionLabel: { zh: '切换区域 (F6)', en: 'Focus Next Region (F6)' }
    }
  ],
  library: 'layout',
  component: 'LayoutShellGrid',
  container: true,
  editor: {
    title: { zh: '壳层网格', en: 'Shell Grid' },
    description: { zh: '多区域工作区布局壳层', en: 'Multi-region workspace layout shell' },
    category: { zh: '布局', en: 'Layout' },
    preview: {
      placeholder: { zh: '主内容区', en: 'Main content' }
    }
  },
  props: {
    layoutId: 'string',
    defaultSidebarWidth: 'number',
    minSidebarWidth: 'number',
    maxSidebarWidth: 'number',
    drawerMode: 'boolean',
    collapseLabel: 'string',
    expandLabel: 'string',
    openDrawerLabel: 'string',
    closeDrawerLabel: 'string',
    focusRegionLabel: 'string',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/**
 * Built-in multi-region workspace layout with toolbar controls, collapsible/drawer sidebar, and
 * `F6` region focus.
 */
export function LayoutShellGrid(props: ILayoutShellGridProps) {
  /** Normalized layout identifier keying persisted dimensions in `localStorage`. */
  const layoutId = props.layoutId ?? 'default'
  /** Default sidebar width in pixels. */
  const defaultSidebarWidth = props.defaultSidebarWidth ?? DEFAULT_SIDEBAR_WIDTH
  /** Minimum sidebar width in pixels. */
  const minSidebarWidth = props.minSidebarWidth ?? DEFAULT_MIN_SIDEBAR_WIDTH
  /** Maximum sidebar width in pixels. */
  const maxSidebarWidth = props.maxSidebarWidth ?? DEFAULT_MAX_SIDEBAR_WIDTH
  /** Mobile/drawer mode flag. */
  const drawerMode = props.drawerMode ?? false

  /** Owning layout controller preserved across re-renders for the same `layoutId`. */
  const controller = useMemo(
    () =>
      createLayoutController({
        layoutId,
        defaultSidebarWidth,
        minSidebarWidth,
        maxSidebarWidth,
        drawerMode
      }),
    [layoutId]
  )

  useEffect(() => {
    controller.updateConfig({
      defaultSidebarWidth,
      minSidebarWidth,
      maxSidebarWidth,
      drawerMode
    })
  }, [controller, defaultSidebarWidth, minSidebarWidth, maxSidebarWidth, drawerMode])

  useEffect(() => controller.attachKeyboard(), [controller])

  /** Live reactive snapshot of layout dimensions, collapse/drawer flags, and focused region. */
  const snapshot = useLayoutSnapshot(controller) ?? controller.getSnapshot()
  /** True when the sidebar region is collapsed. */
  const isSidebarCollapsed = snapshot.collapsed[LayoutRegionId.sidebar] === true
  /** Inline style exposing `--layout-sidebar-width` to descendant regions. */
  const mergedStyle = buildShellGridStyle(props.style, snapshot.sidebarWidth)
  /** Effective `data-testid` applied to the shell grid root. */
  const rootTestId = props.testId ?? 'layout-shell-grid'

  return (
    <LayoutContext.Provider value={controller}>
      <div
        {...(props.attrs as object)}
        data-testid={rootTestId}
        data-layout-id={snapshot.layoutId}
        data-sidebar-width={snapshot.sidebarWidth}
        data-sidebar-collapsed={isSidebarCollapsed ? 'true' : 'false'}
        data-drawer-mode={snapshot.drawerMode ? 'true' : 'false'}
        data-drawer-open={snapshot.drawerOpen ? 'true' : 'false'}
        data-focused-region={snapshot.focusedRegion ?? ''}
        style={mergedStyle}
        className={`flex flex-col overflow-hidden rounded-lg border bg-background ${props.className ?? ''}`}
      >
        <div
          role="toolbar"
          aria-label="Layout controls"
          data-testid="layout-toolbar"
          className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="layout-collapse-btn"
              aria-pressed={isSidebarCollapsed}
              aria-expanded={!isSidebarCollapsed}
              onClick={() => controller.toggleCollapsed(LayoutRegionId.sidebar)}
              className="rounded border bg-background px-2 py-1 text-xs font-medium hover:bg-accent"
            >
              {isSidebarCollapsed
                ? (props.expandLabel ?? 'Expand Sidebar')
                : (props.collapseLabel ?? 'Collapse Sidebar')}
            </button>
            <button
              type="button"
              data-testid="layout-drawer-btn"
              aria-pressed={snapshot.drawerOpen}
              aria-expanded={snapshot.drawerOpen}
              onClick={() => controller.toggleDrawer()}
              className="rounded border bg-background px-2 py-1 text-xs font-medium hover:bg-accent"
            >
              {snapshot.drawerOpen
                ? (props.closeDrawerLabel ?? 'Close Drawer')
                : (props.openDrawerLabel ?? 'Open Drawer')}
            </button>
            <button
              type="button"
              data-testid="layout-focus-region-btn"
              onClick={() => controller.cycleRegionFocus()}
              className="rounded border bg-background px-2 py-1 text-xs font-medium hover:bg-accent"
            >
              {props.focusRegionLabel ?? 'Focus Next Region (F6)'}
            </button>
          </div>
          <span data-testid="layout-status" className="font-mono text-[11px] text-muted-foreground">
            {snapshot.sidebarWidth}px · {snapshot.focusedRegion ?? 'none'}
          </span>
        </div>

        <div
          data-testid="layout-grid-body"
          className="relative flex min-h-[280px] flex-wrap items-stretch overflow-hidden"
        >
          {snapshot.drawerOpen ? (
            <div
              data-testid="layout-drawer-backdrop"
              aria-hidden="true"
              onClick={() => controller.setDrawerOpen(false)}
              className="absolute inset-0 z-10 bg-black/30"
            />
          ) : null}
          {props.children}
        </div>
      </div>
    </LayoutContext.Provider>
  )
}
