/**
 * Browser-safe runtime entry of `@migaia/part-layouts`: pure React layout primitives and error
 * identity with zero `@migaia/part-host` or Node-only imports.
 */
export {
  FreeCanvas,
  LayoutGrid,
  LayoutShell,
  LayoutSidebar,
  LayoutSplit,
  LayoutStack,
  type IFreeCanvasProps,
  type ILayoutAttrs,
  type ILayoutBaseProps,
  type ILayoutGridProps,
  type ILayoutShellProps,
  type ILayoutSidebarProps,
  type ILayoutSplitProps,
  type ILayoutStackProps
} from './components.tsx'
export { PartLayoutsErrorCode, type IPartLayoutsErrorCode } from './error-code.ts'
