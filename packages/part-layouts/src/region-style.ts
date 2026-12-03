/**
 * Placement and surface of a `layout:region` inside `layout:shell-grid`: landmark roles, flex or
 * drawer-overlay positioning, border classes, and registration with the owning `LayoutController`.
 */
import type { CSSProperties } from 'react'
import {
  DEFAULT_ASIDE_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutRegionId,
  type ILayoutSnapshot,
  type LayoutController
} from './runtime.ts'

/** Default ARIA landmark roles mapped by canonical region identifier. */
export const DEFAULT_REGION_ROLES: Readonly<Record<string, string>> = {
  header: 'banner',
  sidebar: 'navigation',
  main: 'main',
  aside: 'complementary',
  footer: 'contentinfo'
}

/** Registers `element` on `controller` when both exist, returning the cleanup disposer. */
export function attachRegionElement(
  controller: LayoutController | undefined,
  regionId: string,
  element: HTMLElement | null
): (() => void) | undefined {
  if (controller === undefined || element === null) return undefined
  return controller.registerRegionElement(regionId, element)
}

/** Computes flex/overlay inline positioning style for a region inside `layout:shell-grid`. */
export function buildRegionStyle(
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
export function regionSurfaceClass(regionId: string, isDrawerOverlay: boolean): string {
  if (regionId === LayoutRegionId.header) return 'border-b bg-card'
  if (regionId === LayoutRegionId.footer) return 'border-t bg-card'
  if (regionId === LayoutRegionId.sidebar) {
    return isDrawerOverlay ? 'border-r bg-card shadow-lg' : 'border-r bg-muted/20'
  }
  if (regionId === LayoutRegionId.aside) return 'border-l bg-muted/10'
  return 'bg-background'
}
