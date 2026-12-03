/**
 * Browser-safe runtime entry of `@migaia/part-plugin-studio`: reusable studio parts, canvas
 * drop/grid/highlight models, layer/event/column forms, graph/palette panels, `DraftWriter`,
 * `EditHistory`, JSON5 printer, and error identity.
 */
export {
  applyDropInsert,
  resolveCanvasDrop,
  type IChildDropBox,
  type IDropConstraint,
  type IDropInsertSpec,
  type IDropResolution,
  type IInsertionLine
} from './canvas/drop.ts'
export { CanvasDropOverlay, type ICanvasDropOverlayProps } from './canvas/drop-overlay.tsx'
export {
  applyFreeDragToPage,
  computeSnapPosition,
  DEFAULT_BASELINE_STEP,
  DEFAULT_GRID_SIZE,
  DEFAULT_GUIDE_THRESHOLD,
  FLOW_SPACING_TOKENS,
  scaleCanvasCoord,
  snapToGrid,
  validateFlowSpacing,
  type IAlignmentGuide,
  type ICanvasRect,
  type ISnapOptions,
  type ISnapResult
} from './canvas/grid.ts'
export {
  CanvasHighlightModel,
  type ICanvasHighlightBox,
  type ICanvasHighlightSnapshot,
  type INodeLayoutEntry
} from './canvas/highlight.ts'
export {
  StudioHighlightOverlay,
  type IStudioHighlightOverlayProps
} from './canvas/highlight-overlay.tsx'
export { DraftWriter, type IDraftWriterOptions, type IDraftWriteStatus } from './draft-writer.ts'
export {
  batchDeleteNodes,
  StudioDocumentController,
  wrapNodeInFragment,
  type IWrapFragmentResult
} from './edit/structure.ts'
export {
  createStudioError,
  ERROR_SOURCE,
  PartStudioErrorCode,
  type IPartStudioErrorCode,
  type IStudioCodedError
} from './error-code.ts'
export { StudioColumnEditor, type IStudioColumnEditorProps } from './form/column-editor.tsx'
export { listCellParts, setColumnCustomCell, type ICellPartOption } from './form/columns.ts'
export {
  StudioEventChainEditor,
  type IStudioEventChainEditorProps
} from './form/event-chain-editor.tsx'
export {
  createEventChain,
  findExportLineInSource,
  reorderChainSteps,
  type IEffectSourceLocation
} from './form/events.ts'
export { StudioLayerInspector, type IStudioLayerInspectorProps } from './form/inspector-form.tsx'
export {
  BINDING_SOURCE_KINDS,
  buildAriaLayerRows,
  buildBindingFromSource,
  editNodeLayer,
  validateStyleHookEntry,
  type IAriaLayerRow,
  type IBindingSourceKind,
  type IBindingSourceSelection,
  type INodeLayerPatch,
  type IStyleHookKind,
  type IStyleHookValidation
} from './form/layers.ts'
export { EditHistory, type IHistoryStep } from './history.ts'
export {
  Json5Token,
  printJson5,
  printJson5Tokens,
  type IJson5Annotations,
  type IJson5Token
} from './json5.ts'
export {
  parseGraphNodeKey,
  queryGraphPanel,
  type IGraphHighlightTarget,
  type IGraphPanelQueryKind,
  type IGraphPanelQueryResult
} from './panels/graph.ts'
export { StudioGraphPanel, type IStudioGraphPanelProps } from './panels/graph-panel.tsx'
export { StudioLibraryPalette, type IStudioLibraryPaletteProps } from './panels/library-palette.tsx'
export {
  applyLibraryUpgrade,
  buildPaletteGroups,
  diffLibraryUpgrade,
  LibraryLockController,
  PALETTE_SCOPES,
  type ILibraryLockEntry,
  type ILibraryLockFile,
  type ILibraryUpgradeDiff,
  type IPaletteGroups,
  type IPaletteItem,
  type IPaletteScope
} from './panels/palette.ts'
export {
  WorkbenchAuditTable,
  type IWorkbenchAuditEntry,
  type IWorkbenchAuditTableProps
} from './parts/audit-table/index.tsx'
export { StudioCanvas, type IStudioCanvasProps } from './parts/canvas/index.tsx'
export { StudioCodeBlock, type IStudioCodeBlockProps } from './parts/code-block/index.tsx'
export {
  WorkbenchCommandBar,
  type IWorkbenchCommandBarProps,
  type IWorkbenchCommandItem
} from './parts/command-bar/index.tsx'
export {
  WorkbenchLibraryBrowser,
  type IWorkbenchLibraryBrowserProps,
  type IWorkbenchMaterialItem
} from './parts/library-browser/index.tsx'
export {
  WorkbenchMemberList,
  type IWorkbenchMemberItem,
  type IWorkbenchMemberListProps
} from './parts/member-list/index.tsx'
export {
  StudioOutline,
  type IStudioOutlineNode,
  type IStudioOutlineProps
} from './parts/outline/index.tsx'
export {
  WorkbenchReleasePipeline,
  type IWorkbenchReleaseChannel,
  type IWorkbenchReleasePipelineProps
} from './parts/release-pipeline/index.tsx'
export { StudioStatusBadge, type IStudioStatusBadgeProps } from './parts/status-badge/index.tsx'
export {
  StudioPreviewSession,
  type IPreviewSyncResult,
  type ISessionProblem,
  type IStudioPreviewSessionOptions,
  type IStudioSessionAdapter,
  type IStudioSessionSyncResult
} from './session.ts'
export { studioErrorText } from './text.ts'
export {
  findNodeElement,
  HighlightTracker,
  hitTestNode,
  measureHostRect,
  measureNodeRect,
  nearestContainer,
  snapWithGuides
} from './helpers/canvas-geometry.ts'
export {
  addChainModifier,
  appendChainStep,
  applyInsertNode,
  applyMoveFreeNode,
  applyNodePatch,
  applyRemoveNode,
  formatResetOn,
  formatResetOnEntry,
  normalizeBoundary,
  normalizeChain,
  parseResetOn,
  parseResetOnToken,
  removeChainModifier,
  removeChainStep,
  replaceChainStep,
  updateChainModifierMs
} from './helpers/draft-ops.ts'
export {
  DEFAULT_ECOMMERCE_PRESET,
  PRESET_BLOCK_KEYS,
  PRESET_BLOCK_META,
  renderPresetFilesClient
} from './helpers/preset-ops.ts'
export {
  applyBatchNodes,
  applyCopyNode,
  applyMoveNode,
  applyNodeExtrasPatch,
  applyWrapFragment,
  getSiblingBounds,
  safeParseJson
} from './helpers/structure-ops.ts'
export {
  ARIA_KEYS,
  BASELINE,
  bindingText,
  buildPartLookup,
  chainOf,
  clone,
  collectContextsInScope,
  collectIds,
  COLUMN_FORMATS,
  countNodes,
  FREE_AXES,
  freshId,
  GRID,
  GUIDE_SNAP,
  inferColumns,
  isBinding,
  isEventRef,
  isItemBinding,
  liveRow,
  locate,
  lookupPart,
  slotNodesOf,
  snap,
  STYLE_PROPS,
  type IPartLookup
} from './helpers/tree.ts'
export type {
  IBinding,
  IBindOption,
  IBoundarySpec,
  IBoundaryView,
  ICanvasOverlayApi,
  ICanvasOverlayContext,
  IChain,
  IColumn,
  IColumnRowItem,
  IDeriveItem,
  IDropHint,
  IEdge,
  IEventChainRow,
  IFreeBox,
  IGraphTargetOption,
  IGuide,
  IHighlightRect,
  IHighlightSnapshot,
  IItemBinding,
  ILayerKvRow,
  ILocatedNode,
  IModifier,
  INode,
  INodePatch,
  IOverlayBox,
  IPage,
  IProjectSummary,
  IProjectsResponse,
  IPropFieldRow,
  ISelectOption,
  ISourceItem,
  IState,
  IStep,
  IStoreCardItem,
  IUnit,
  IWritePageResult,
  IWriteStatus
} from './helpers/types.ts'
export type {
  INodeExtrasView,
  IPaletteGroup,
  IPaletteOrigin,
  IPresetBlock,
  IPresetBlockKey,
  IPresetRenderedFile,
  IPresetSpec,
  IPresetSummary,
  IStructureAction,
  IStructureToolbarView,
  IUnitConfigSaveDetail,
  IUnitKindEditable
} from './helpers/types-ext.ts'

export { useCanvasOverlay } from './studio-helpers/canvas-overlay.ts'
export type { IAgentActivityItem } from './studio-helpers/types-ext.ts'
export {
  buildColumnRows,
  buildLayerRows,
  buildPropRows,
  collectProjectMaterials,
  emptySelection,
  STUDIO_LITERAL,
  STUDIO_STYLE_ADD_OPTIONS,
  STUDIO_UNSET
} from './studio-helpers/selection-rows.ts'
export {
  buildContractRows,
  collectTraceAndImpact,
  emptyGraphView,
  localizeGraphKind,
  STUDIO_GRAPH_DEPTH_OPTIONS,
  type IContractRow,
  type IInspectorRelation,
  type IKindChip,
  type IMapEdge,
  type IMapNode
} from './studio-helpers/graph-projection.ts'
export {
  applyStructureLocalFallback,
  buildStructureEditRequest
} from './studio-helpers/structure-request.ts'
export {
  applyNodeStatePatch,
  applyPageSettingsPatch,
  applyResponsivePatch,
  buildVscodeFileUrl,
  generateModelFormNode,
  generateTableColumnsFromModel,
  insertNodeIntoParent,
  type IExpressivePage,
  type IModelFieldSpec,
  type IPageSettingsPatch
} from './studio-helpers/expressive-ops.ts'
export {
  StudioExpressiveInspector,
  type IStudioExpressiveInspectorProps
} from './parts/expressive-inspector/index.tsx'
export {
  StudioPageSettingsPanel,
  type IPageSettingsOption,
  type IPageTextValues,
  type IStudioPageSettingsPanelProps
} from './parts/page-settings-panel/index.tsx'
export {
  PAGE_SETTINGS_NONE,
  pageFieldChange,
  pageMetadataJson,
  PageTextName,
  routeCommit,
  routeParams,
  type IPageSettingsChange
} from './studio-helpers/page-settings.ts'
export {
  StudioPartPreview,
  type IPreviewPartComponent,
  type IStudioPartPreviewProps
} from './parts/part-preview/index.tsx'
export {
  HIDDEN_INSPECTOR_PROPS,
  humanPartName,
  humanPropLabel
} from './studio-helpers/human-labels.ts'
export {
  applyDesignerTreeAction,
  CONTENT_SLOT,
  designerGrid,
  designerRegions,
  isSlotChild,
  layoutIdFromName,
  layoutSlotsOf,
  newLayoutRoot,
  stripLiteralLabels,
  type IDesignerGrid,
  type IDesignerRegionsInput,
  type ILayoutDeviceWidth,
  type ILayoutPageRef,
  type ILiteralLabel
} from './parts/layout-designer/tree.ts'
export {
  LayoutRegionKind,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion,
  type ILayoutGapStep
} from './parts/layout-designer/model.ts'
export {
  isBilingualLiteral,
  isEditableTextProp,
  isMessageRefValue,
  resolveDefaultMessagesUnitId,
  resolveI18nField,
  type IResolvedI18nField
} from './studio-helpers/i18n-catalog.ts'
export {
  applyBaseLayoutClassName,
  applyResponsiveLayoutPatch,
  extractThemeSpacingTokens,
  readNodeLayoutView,
  type ILayoutPatch,
  type ILayoutView,
  type ISpacingTokenOption
} from './studio-helpers/layout-tokens.ts'
export {
  resolveDerivedAriaRole,
  resolveSupportedStates
} from './studio-helpers/state-capabilities.ts'
export {
  StudioInspectorSection,
  type IStudioInspectorSectionProps
} from './parts/inspector-section/index.tsx'
export { StudioLayoutEditor, type IStudioLayoutEditorProps } from './parts/layout-editor/index.tsx'
export {
  StudioStateEditor,
  type IStateEditDetail,
  type IStudioStateEditorProps
} from './parts/state-editor/index.tsx'
export {
  StudioA11yEditor,
  type IA11yI18nCommit,
  type IStudioA11yEditorProps
} from './parts/a11y-editor/index.tsx'
export {
  StudioAdvancedTools,
  type IStudioAdvancedToolsProps
} from './parts/advanced-tools/index.tsx'
export {
  followMove,
  newStep,
  optionLabel,
  readStepArg,
  stepArgTestId,
  stepListKey,
  stepTypeOf,
  writeStepArg,
  type IStepRecord,
  type IStepUnitDefaults
} from './studio-helpers/step-forms.ts'
export {
  StudioStepPalette,
  type IStudioStepPaletteProps
} from './parts/event-chain-row/step-palette.tsx'
export { StepList, StudioEventStepRow, type IStepListProps } from './parts/event-step-row/index.tsx'
export type {
  IEditCodeDetail,
  IStepEditContext,
  IStepPath,
  IStepTextDetail
} from './parts/event-step-row/step-context.ts'
export {
  StudioBehaviourCodePanel,
  type IStudioBehaviourCodePanelProps
} from './parts/behaviour-code-panel/index.tsx'
export {
  behaviourErrorText,
  insertIndent,
  type IBehaviourError
} from './studio-helpers/behaviour-code.ts'
export {
  FRAGMENT_TEXT_PARAM,
  fragmentDraftReady,
  fragmentParamCandidates,
  fragmentParamsRecord,
  fragmentParamsWith,
  fragmentParamsWithout,
  fragmentSlug,
  instanceParamRows,
  nextFragmentDraft,
  paramValueOf,
  textParamValue,
  type IFragmentDraft,
  type IFragmentDraftField,
  type IFragmentParam,
  type IFragmentParamRow
} from './studio-helpers/fragments.ts'
export {
  StudioFragmentsList,
  type IStudioFragmentListItem,
  type IStudioFragmentOpenDetail,
  type IStudioFragmentsListProps
} from './parts/fragments-list/index.tsx'
export {
  StudioFragmentEditor,
  type IStudioFragmentEditorProps,
  type IStudioFragmentParamsChange
} from './parts/fragment-editor/index.tsx'
export {
  StudioFragmentParams,
  type IStudioFragmentParamSet,
  type IStudioFragmentParamsProps
} from './parts/fragment-params/index.tsx'
