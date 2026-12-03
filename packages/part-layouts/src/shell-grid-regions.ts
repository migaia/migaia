/**
 * Canonical regions of `layout:shell-grid`, in display order, for editors and validators that
 * inspect its grid and slots.
 */
import {
  DEFAULT_MAX_SIDEBAR_WIDTH,
  DEFAULT_MIN_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LayoutRegionId
} from './runtime.ts'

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
