/** Public barrel for the Layouts & Regions plugin (`plugins/layout/index.ts`). */
export {
  LayoutContext,
  useLayoutController,
  useLayoutSnapshot,
  useOptionalLayoutController
} from './context.ts'
export {
  clampSplitterSize,
  SplitterDragSession,
  type ISplitterAxis,
  type ISplitterDragSessionOptions,
  type ISplitterEdge,
  type ISplitterResizeDetail,
  type ISplitterResizeHandler
} from './drag.ts'
export { LayoutCardRegion, type ILayoutCardRegionProps } from './parts/card-region/index.tsx'
export { LayoutDragRegion, type ILayoutDragRegionProps } from './parts/drag-region/index.tsx'
export {
  LayoutDragScaleRegion,
  type ILayoutDragScaleRegionProps
} from './parts/drag-scale-region/index.tsx'
export { LayoutGrid, type ILayoutGridProps } from './parts/grid/index.tsx'
export { LayoutNativeRegion, type ILayoutNativeRegionProps } from './parts/native-region/index.tsx'
export { LayoutScaleRegion, type ILayoutScaleRegionProps } from './parts/scale-region/index.tsx'
export type { IRegionMoveDetail, IRegionMoveHandler } from './region-move-input.ts'
export { SHELL_GRID_REGIONS, type IShellGridRegionInfo } from './shell-grid-regions.ts'
export {
  createLayoutController,
  createLayoutError,
  DEFAULT_ASIDE_WIDTH,
  DEFAULT_MAX_SIDEBAR_WIDTH,
  DEFAULT_MIN_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  LAYOUT_ERROR_SOURCE,
  LAYOUT_REGION_ORDER,
  LAYOUT_STORAGE_PREFIX,
  LayoutController,
  LayoutErrorCode,
  LayoutRegionId,
  LayoutStore,
  RegionFocusKeyListener,
  storageKeyForLayout,
  type ILayoutControllerOptions,
  type ILayoutSnapshot,
  type IPersistedLayoutState
} from './runtime.ts'
