/**
 * Browser-safe runtime entry of `@migaia/part-plugin-studio`: pure React studio components,
 * `useStudioLiveTick`, undo/redo `EditHistory`, JSON5 formatter, and error identity with zero
 * `@migaia/part-host` or Node-only imports.
 */
export {
  StudioCanvas,
  StudioColumnEditor,
  StudioDeriveRow,
  StudioInspectorProps,
  StudioOutline,
  StudioPaletteItem,
  StudioSourceRow,
  StudioStoreCard,
  useStudioLiveTick,
  type IStudioAttrs,
  type IStudioBaseProps,
  type IStudioBindPropEvent,
  type IStudioCanvasProps,
  type IStudioCanvasReadyEvent,
  type IStudioColumnDef,
  type IStudioColumnEditorProps,
  type IStudioDeriveRowEvent,
  type IStudioDeriveRowProps,
  type IStudioDropPartEvent,
  type IStudioInspectorProps,
  type IStudioLiveTickOptions,
  type IStudioLiveTickSnapshot,
  type IStudioNodeRefEvent,
  type IStudioOutlineNode,
  type IStudioOutlineProps,
  type IStudioPaletteEvent,
  type IStudioPaletteItemProps,
  type IStudioPatchFieldEvent,
  type IStudioReorderEvent,
  type IStudioSourceRowEvent,
  type IStudioSourceRowProps,
  type IStudioStoreCardProps,
  type IStudioStoreResetEvent,
  type IStudioUpdateEventPayload,
  type IStudioUpdatePropEvent,
  type IStudioViewport
} from './components.tsx'
export { EditHistory } from './history.ts'
export {
  printJson5,
  printJson5Tokens,
  Json5Token,
  type IJson5Annotations,
  type IJson5Token
} from './json5.ts'
export { ERROR_SOURCE, PartStudioErrorCode, type IPartStudioErrorCode } from './error-code.ts'
