/**
 * Browser-safe runtime entry of `@migaia/part-plugin-shadcn`: pure React UI components, catalog
 * metadata, token styles, and error identity with zero `@migaia/part-host` or Node-only imports.
 */
export {
  Badge,
  Button,
  Card,
  Checkbox,
  DataTable,
  Dialog,
  Input,
  Progress,
  ScrollArea,
  Select,
  Skeleton,
  Switch,
  Tabs,
  Text,
  Textarea,
  Tooltip,
  type IDataTableCellProps,
  type IDataTableColumn
} from './components.tsx'
export {
  SHADCN_COMPONENTS,
  ShadcnComponent,
  ShadcnGroup,
  ShadcnStyles,
  ShadcnSubpath,
  type IShadcnComponentEntry
} from './catalog.ts'
export { shadcnStyles, typesetStyles } from './styles.ts'
export { ShadcnToken } from './tokens.ts'
export { PartDialogAttribute, SCROLL_AREA_ATTRIBUTE, SHADCN_PLUGIN } from './text.ts'
export { ERROR_SOURCE, ShadcnErrorCode, type IShadcnErrorCode } from './error-code.ts'
