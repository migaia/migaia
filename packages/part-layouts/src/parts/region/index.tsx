/**
 * Named workspace region part (`layout:region`): registers its DOM element with the owning
 * `LayoutController` for `F6` focus cycling, reflects collapse and drawer overlay presentation, and
 * exposes landmark ARIA semantics named by `title`. A region header is metadata around it.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  attachRegionElement,
  buildRegionStyle,
  DEFAULT_REGION_ROLES,
  regionSurfaceClass
} from '../../region-style.ts'
import { LayoutRegionId, useLayoutSnapshot, useOptionalLayoutController } from '../../runtime.ts'

/** Props accepted by `LayoutRegion`. */
export type ILayoutRegionProps = {
  readonly regionId?: string
  readonly title?: string
  readonly role?: string
  readonly defaultWidth?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  examples: [
    {
      regionId: 'sidebar',
      title: { zh: '导航', en: 'Navigation' },
      role: 'navigation',
      defaultWidth: 240,
      className: 'p-2',
      testId: 'layout-region-nav'
    }
  ],
  escape: {
    reason: 'registers its element with the layout controller for focus, collapse and drawer',
    kind: 'dom-measure'
  },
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
    defaultWidth: 'number',
    className: 'string',
    testId: 'string'
  },
  events: []
})

/**
 * Named focusable layout region participating in `LayoutController` focus cycling and
 * collapse/drawer state; renders only its landmark and children.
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
      <div className="flex flex-1 flex-col gap-2">{props.children}</div>
    </section>
  )
}
