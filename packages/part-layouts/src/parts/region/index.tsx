/**
 * Named workspace region part (`layout:region`): Registers its DOM element with the owning
 * `LayoutController` for `F6` focus cycling, reflects collapse and drawer overlay presentation, and
 * exposes landmark ARIA semantics.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  DEFAULT_ASIDE_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutRegionId,
  useLayoutSnapshot,
  useOptionalLayoutController,
  type ILayoutSnapshot,
  type LayoutController
} from '../../runtime.ts'

/** Props accepted by `LayoutRegion`. */
export type ILayoutRegionProps = {
  readonly regionId?: string
  readonly title?: string
  readonly role?: string
  readonly collapsible?: boolean
  readonly defaultWidth?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

/** Default ARIA landmark roles mapped by canonical region identifier. */
const DEFAULT_REGION_ROLES: Readonly<Record<string, string>> = {
  header: 'banner',
  sidebar: 'navigation',
  main: 'main',
  aside: 'complementary',
  footer: 'contentinfo'
}

/** Registers `element` on `controller` when both exist, returning the cleanup disposer. */
function attachRegionElement(
  controller: LayoutController | undefined,
  regionId: string,
  element: HTMLElement | null
): (() => void) | undefined {
  if (controller === undefined || element === null) return undefined
  return controller.registerRegionElement(regionId, element)
}

/** Computes flex/overlay inline positioning style for a region inside `layout:shell-grid`. */
function buildRegionStyle(
  regionId: string,
  base: CSSProperties | undefined,
  snapshot: ILayoutSnapshot | undefined,
  defaultWidth: number | undefined,
  isDrawerOverlay: boolean
): CSSProperties {
  if (regionId === LayoutRegionId.header) {
    return { order: 0, flex: '0 0 100%', width: '100%', ...base }
  }
  if (regionId === LayoutRegionId.footer) {
    return { order: 5, flex: '0 0 100%', width: '100%', ...base }
  }
  if (regionId === LayoutRegionId.sidebar) {
    /** Active sidebar pixel width from controller snapshot or fallback. */
    const width = snapshot?.sidebarWidth ?? defaultWidth ?? DEFAULT_SIDEBAR_WIDTH
    if (isDrawerOverlay) {
      return {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        zIndex: 20,
        width: `${width}px`,
        ...base
      }
    }
    return { order: 1, flex: '0 0 auto', width: `${width}px`, ...base }
  }
  if (regionId === LayoutRegionId.aside) {
    /** Active aside pixel width from controller snapshot or fallback. */
    const width = snapshot?.sizes[LayoutRegionId.aside] ?? defaultWidth ?? DEFAULT_ASIDE_WIDTH
    return { order: 4, flex: '0 0 auto', width: `${width}px`, ...base }
  }
  return { order: 3, flex: '1 1 0%', minWidth: 0, ...base }
}

/** Returns region-specific border and surface utility classes. */
function regionSurfaceClass(regionId: string, isDrawerOverlay: boolean): string {
  if (regionId === LayoutRegionId.header) return 'border-b bg-card'
  if (regionId === LayoutRegionId.footer) return 'border-t bg-card'
  if (regionId === LayoutRegionId.sidebar) {
    return isDrawerOverlay ? 'border-r bg-card shadow-lg' : 'border-r bg-muted/20'
  }
  if (regionId === LayoutRegionId.aside) return 'border-l bg-muted/10'
  return 'bg-background'
}

export default definePart({
  examples: [{ regionId: 'main', title: { zh: '工作区', en: 'Workspace' }, role: 'main' }],
  library: 'layout',
  component: 'LayoutRegion',
  container: true,
  editor: {
    title: { zh: '区域容器', en: 'Region' },
    description: { zh: '可折叠的工作区命名区域', en: 'Collapsible named workspace region' },
    category: { zh: '布局', en: 'Layout' },
    preview: {
      placeholder: true
    }
  },
  props: {
    regionId: { type: 'string', options: ['header', 'sidebar', 'main', 'aside', 'footer'] },
    title: 'string',
    role: 'string',
    collapsible: 'boolean',
    defaultWidth: 'number',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/**
 * Named focusable layout region participating in `LayoutController` focus cycling and
 * collapse/drawer state.
 */
export function LayoutRegion(props: ILayoutRegionProps) {
  /** Owning layout controller when mounted inside `layout:shell-grid`. */
  const controller = useOptionalLayoutController()
  /** Live reactive layout snapshot when attached to a controller. */
  const snapshot = useLayoutSnapshot(controller)
  /** Normalized region identifier defaulting to `'main'`. */
  const regionId = props.regionId ?? LayoutRegionId.main
  /** DOM reference registered with the owning `LayoutController`. */
  const regionRef = useRef<HTMLElement>(null)

  useEffect(
    () => attachRegionElement(controller, regionId, regionRef.current),
    [controller, regionId]
  )

  /** True when this region currently holds layout focus. */
  const isFocused = snapshot?.focusedRegion === regionId
  /** True when this region is collapsed in controller state. */
  const isCollapsed = snapshot?.collapsed[regionId] === true
  /** True when this region is the sidebar rendered in open drawer overlay mode. */
  const isDrawerOverlay = regionId === LayoutRegionId.sidebar && snapshot?.drawerOpen === true
  /** True when this region is hidden because it is collapsed or closed in drawer mode. */
  const isHidden =
    regionId === LayoutRegionId.sidebar
      ? !isDrawerOverlay && (snapshot?.drawerMode === true || isCollapsed)
      : isCollapsed
  /** Resolved ARIA role for this region landmark. */
  const resolvedRole = props.role ?? DEFAULT_REGION_ROLES[regionId] ?? 'region'
  /** Computed layout inline styles for this region. */
  const mergedStyle = buildRegionStyle(
    regionId,
    props.style,
    snapshot,
    props.defaultWidth,
    isDrawerOverlay
  )
  /** Focus ring styling when this region is active. */
  const focusClass = isFocused ? 'ring-2 ring-inset ring-primary/70' : ''
  /** Explicit `data-testid` override falling back to `layout-region-<regionId>`. */
  const resolvedTestId = props.testId ?? `layout-region-${regionId}`

  return (
    <section
      ref={regionRef}
      {...(props.attrs as object)}
      tabIndex={-1}
      role={resolvedRole}
      aria-label={props.title ?? regionId}
      data-testid={resolvedTestId}
      data-region={regionId}
      data-region-focused={isFocused ? 'true' : 'false'}
      data-collapsed={isCollapsed ? 'true' : 'false'}
      data-drawer={
        isDrawerOverlay || (regionId === LayoutRegionId.sidebar && snapshot?.drawerMode)
          ? 'true'
          : undefined
      }
      data-drawer-open={isDrawerOverlay ? 'true' : undefined}
      hidden={isHidden}
      onFocus={() => controller?.markFocusedRegion(regionId)}
      style={mergedStyle}
      className={`flex flex-col gap-2 overflow-auto p-3 outline-none ${regionSurfaceClass(regionId, isDrawerOverlay)} ${focusClass} ${props.className ?? ''}`}
    >
      {props.title || props.collapsible ? (
        <div className="flex items-center justify-between gap-2 border-b pb-1.5">
          {props.title ? (
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {props.title}
            </h3>
          ) : (
            <span />
          )}
          {props.collapsible && controller !== undefined ? (
            <button
              type="button"
              data-testid={`layout-region-collapse-${regionId}`}
              aria-label={`Collapse ${props.title ?? regionId}`}
              onClick={() => controller.toggleCollapsed(regionId)}
              className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              Hide
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-1 flex-col gap-2">{props.children}</div>
    </section>
  )
}
