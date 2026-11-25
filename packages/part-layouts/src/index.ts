/**
 * Public entry of `@migaia/part-layouts`: configurable layout primitives plugin (`layout:*`), pure
 * React layout components, and error identity.
 */
export {
  layoutsCodegenPlugin as layoutsPlugin,
  layoutsCodegenPlugin,
  type ILayoutsCodegenPluginOptions as ILayoutsPluginOptions,
  type ILayoutsCodegenPluginOptions
} from './codegen.ts'
export {
  FreeCanvas,
  LayoutGrid,
  LayoutShell,
  LayoutSidebar,
  LayoutSplit,
  LayoutStack,
  PartLayoutsErrorCode,
  type IFreeCanvasProps,
  type ILayoutAttrs,
  type ILayoutBaseProps,
  type ILayoutGridProps,
  type ILayoutShellProps,
  type ILayoutSidebarProps,
  type ILayoutSplitProps,
  type ILayoutStackProps,
  type IPartLayoutsErrorCode
} from './runtime-entry.ts'
