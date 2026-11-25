/**
 * Browser-safe runtime entry of `@migaia/part-plugin-studio`: reusable studio parts, `DraftWriter`,
 * `EditHistory`, JSON5 printer, and error identity.
 */
export { DraftWriter, type IDraftWriterOptions, type IDraftWriteStatus } from './draft-writer.ts'
export { ERROR_SOURCE, PartStudioErrorCode, type IPartStudioErrorCode } from './error-code.ts'
export { EditHistory, type IHistoryStep } from './history.ts'
export {
  Json5Token,
  printJson5,
  printJson5Tokens,
  type IJson5Annotations,
  type IJson5Token
} from './json5.ts'
export { StudioCanvas, type IStudioCanvasProps } from './parts/canvas/index.tsx'
export { StudioCodeBlock, type IStudioCodeBlockProps } from './parts/code-block/index.tsx'
export {
  StudioOutline,
  type IStudioOutlineNode,
  type IStudioOutlineProps
} from './parts/outline/index.tsx'
export { StudioStatusBadge, type IStudioStatusBadgeProps } from './parts/status-badge/index.tsx'
