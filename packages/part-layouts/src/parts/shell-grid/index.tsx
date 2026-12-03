/**
 * Multi-region workspace shell layout part (`layout:shell-grid`): provides `LayoutContext`, wires
 * `F6` / `Shift+F6` keyboard navigation, shows the drawer backdrop, and hosts `layout:region`,
 * `layout:splitter` and `layout:control` children. Its toolbar is metadata around controls.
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
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Merges the active `--layout-sidebar-width` CSS custom property onto user-supplied inline styles. */
function buildShellGridStyle(base: CSSProperties | undefined, sidebarWidth: number): CSSProperties {
  return { ...base, ['--layout-sidebar-width' as string]: `${sidebarWidth}px` }
}

export default definePart({
  examples: [
    {
      layoutId: 'workspace-shell',
      defaultSidebarWidth: 256,
      minSidebarWidth: 180,
      maxSidebarWidth: 420,
      drawerMode: false,
      className: 'h-full',
      testId: 'workspace-shell'
    }
  ],
  escape: {
    reason: 'owns the layout controller, F6 focus keys and the drawer backdrop',
    kind: 'dom-measure'
  },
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
    className: 'string',
    testId: 'string'
  },
  events: []
})

/** Built-in multi-region workspace layout with a collapsible/drawer sidebar and `F6` region focus. */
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

  return (
    <LayoutContext.Provider value={controller}>
      <div
        {...(props.attrs as object)}
        data-testid={props.testId ?? 'layout-shell-grid'}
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
