/** Public barrel for the Layouts & Regions plugin (`plugins/layout/index.ts`). */
export {
  LayoutContext,
  useLayoutController,
  useLayoutSnapshot,
  useOptionalLayoutController
} from './context.ts'
export {
  SplitterDragSession,
  type ISplitterResizeDetail,
  type ISplitterResizeHandler
} from './drag.ts'
export { SHELL_GRID_REGIONS, type IShellGridRegionInfo } from './parts/shell-grid/index.tsx'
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
