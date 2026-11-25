/**
 * Public entry of `@migaia/part-plugin-shadcn`: configurable shadcn UI library plugin
 * (`shadcnPlugin(options?)`), pure React UI components, catalog metadata, and token styles.
 */
export {
  shadcnCodegenPlugin as shadcnPlugin,
  shadcnCodegenPlugin,
  type IShadcnCodegenPluginOptions as IShadcnPluginOptions,
  type IShadcnCodegenPluginOptions
} from './codegen.ts'
export {
  Badge,
  Button,
  Card,
  Checkbox,
  DataTable,
  Dialog,
  ERROR_SOURCE,
  Input,
  PartDialogAttribute,
  Progress,
  SCROLL_AREA_ATTRIBUTE,
  ScrollArea,
  Select,
  SHADCN_COMPONENTS,
  SHADCN_PLUGIN,
  ShadcnComponent,
  ShadcnErrorCode,
  ShadcnGroup,
  ShadcnStyles,
  ShadcnSubpath,
  ShadcnToken,
  shadcnStyles,
  Skeleton,
  Switch,
  Tabs,
  Text,
  Textarea,
  Tooltip,
  typesetStyles,
  type IDataTableCellProps,
  type IDataTableColumn,
  type IShadcnComponentEntry,
  type IShadcnErrorCode
} from './runtime-entry.ts'
