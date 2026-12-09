/**
 * UI store: active inspector tab, canvas select/grid toggles, graph query, iframe reload counter,
 * active locale, live write/paint status, pending write timestamp, and the unit creator, dataset
 * editor, fragment parameter and error boundary drafts, and the model generator pick.
 */
import { buildDefineTemplate, defineStore } from '@migaia/part-host'
import type { IExtrasFields } from '../helpers/extras-fields.ts'
import { THEME_TOKEN_DEFAULTS } from '../helpers/theme-tokens.ts'
import type { IWriteStatus } from '../types.ts'

/** Active right-rail tab identifier. */
export type IStudioTab = 'inspect' | 'code' | 'data' | 'graph' | 'page' | 'behaviour' | 'fragment'

/**
 * Text typed in one error boundary field of the inspector and not yet written. `field` is
 * `fallback`, `fallbackText` or `resetOn`; an empty `nodeId` means nothing is being typed.
 */
export type IBoundaryDraft = {
  readonly nodeId: string
  readonly field: string
  readonly text: string
}

/** User-selectable editor theme mode. */
export type IStudioThemeMode = 'system' | 'dark' | 'light'

/**
 * What the binding picker writes: `prop` binds the prop named `prop` of the selected node; `rows`
 * sets the source of the node's list template and offers array sources only.
 */
export type IBindingPickerMode = 'prop' | 'rows'

/** Binding picker state. */
export type IBindingPickerState = {
  readonly open: boolean
  readonly mode: IBindingPickerMode
  /** Prop the picker binds (`prop` mode only). */
  readonly prop: string
  /** Search text; rows whose label contains it stay, with their ancestors. */
  readonly search: string
  /** Node the picker was opened on; another selected node shows the picker closed. */
  readonly nodeId: string
}

/** One recent agent activity item received over Vite HMR `tianshu:agent-map`. */
export type IAgentActivityItem = {
  readonly type: 'read' | 'edit' | 'check' | 'impact'
  readonly tool: string
  readonly addresses: readonly string[]
  readonly detail?: string
  readonly ts: number
}

/** One revision of a hosted project as the catalog lists it (`GET …/tree/changes`). */
export type IProjectChange = {
  readonly rev: number
  /** `human`, `agent` or `generator`; null on revisions stored before it was kept. */
  readonly authorKind: string | null
  readonly actor: string
  readonly at: string
  readonly changed: readonly string[]
  readonly deleted: readonly string[]
  /** True while undo still applies: no later revision touched the same files. */
  readonly undoable: boolean
  /** Revision this one undid, when it is an undo. */
  readonly undoOf?: number
}

/** JSON cell props typed for one column of one table, not yet written. */
export type IColumnCellDraft = {
  readonly nodeId: string
  /** Column index; -1 when no column is being typed in. */
  readonly index: number
  readonly text: string
}

/**
 * Button label typed in both languages for one column of one table, with the stored texts typing
 * started from: the typed texts are shown while the stored label is still `base`.
 */
export type IColumnLabelDraft = {
  readonly nodeId: string
  /** Column index; -1 when no label is being typed. */
  readonly index: number
  readonly zh: string
  readonly en: string
  readonly base: { readonly zh: string; readonly en: string }
}

/** Config text typed for one unit in the Data tab unit config editor, not yet saved. */
/**
 * Entry name typed into row `index` of the unit config row form for unit `kind`:`id`, held until
 * the row loses focus or is submitted, so a rename is one edit; `index` is -1 when nothing is
 * typed.
 */
/** Text typed into one cell of the messages table, committed on blur: `lang` is `zh` or `en`. */
export type IMessageDraft = {
  readonly unitId: string
  readonly key: string
  readonly lang: string
  readonly text: string
}

/**
 * Text typed into one row form cell, shown while the user types and written on blur or Enter:
 * `field` is `name` (a rename), `text` or `extra` (list text read only once typing ends); `index`
 * is -1 when nothing is typed.
 */
export type IUnitFormCellDraft = {
  readonly kind: string
  readonly id: string
  readonly index: number
  readonly field: string
  readonly text: string
}

/**
 * Toast reporting how the last action ended. `seq` grows with each report so a repeated message
 * shows again; 0 means no toast is shown. `tone` is `ok` for done, `danger` for refused.
 */
export type IEditorToast = {
  readonly seq: number
  readonly tone: 'ok' | 'danger'
  readonly message: string
}

/** Text about one unit `kind`:`id`, shown only while that unit is open in the unit config editor. */
export type IUnitText = {
  readonly kind: string
  readonly id: string
  readonly text: string
}

export type IUnitConfigDraft = {
  readonly kind: string
  readonly id: string
  readonly text: string
}

/**
 * Bilingual text typed into text `name` of owner `nodeId` (a node for a text prop, a page for the
 * page title or description); `committed` once written, so the field shows the catalog text again
 * as soon as the catalog knows it.
 */
export type ITextDraft = {
  readonly nodeId: string
  readonly name: string
  readonly zh: string
  readonly en: string
  readonly committed: boolean
}

/**
 * Text typed into the plain input of argument `name` of the step owned by `owner` (see
 * `stepOwner`); shown until the input commits it.
 */
export type IStepInputDraft = {
  readonly owner: string
  readonly name: string
  readonly text: string
}

/**
 * Inline add-page form of the top bar: whether it is open, the page id, route and title typed into
 * it, and the error shown for an id that is not kebab case.
 */
export type IAddPageDraft = {
  readonly open: boolean
  readonly pageId: string
  readonly route: string
  readonly title: string
  readonly error: string
  /** True while the page is being created; the form sends no second request meanwhile. */
  readonly busy?: boolean
}

/** Layer extras fields typed for node `nodeId`; shown over its stored values while it is selected. */
export type IExtrasDraft = {
  readonly nodeId: string
  readonly fields: IExtrasFields
}

/**
 * Route typed into the page settings route input of page `pageId` over the route `base`; shown only
 * while that page is open with that route, so a write or a page switch drops it.
 */
export type IPageRouteDraft = {
  readonly pageId: string
  readonly base: string
  readonly text: string
}

/**
 * Value typed into the page settings row of layout prop `name` of page `pageId`, over the stored
 * value `base`; shown only while the stored value is still `base`.
 */
/**
 * Actions typed into the card of store `id` over its stored actions text `base`; shown only while
 * the stored text is still `base`.
 */
export type IStoreActionsDraft = {
  readonly id: string
  readonly base: string
  readonly text: string
}

/** Value typed into one layout prop row over its stored value `base`. */
export type ILayoutParamDraft = {
  readonly pageId: string
  readonly name: string
  readonly base: string
  readonly text: string
}

/**
 * Names and id typed into the save-as-fragment dialog; `idEdited` once the id was typed, so the
 * English name no longer fills it.
 */
export type IFragmentDraft = {
  readonly zh: string
  readonly en: string
  readonly id: string
  readonly idEdited: boolean
  /** Why the last save was refused; the dialog stays open showing it until the next edit. */
  readonly error?: string
}

/** Interaction state tab picked in the states editor, with the node it was picked on. */
export type IStateTab = {
  readonly nodeId: string
  readonly state: string
}

/** Parts palette filter: every part, recently dragged parts, or starred favourites. */
export type IPaletteFilter = 'all' | 'recent' | 'favs'

/** Shape of the studio UI store. */
export type IUiState = {
  readonly tab: IStudioTab
  readonly selectMode: boolean
  readonly showGrid: boolean
  readonly deviceWidth: 'desktop' | 'tablet' | 'mobile'
  readonly previewState: string
  readonly queryKind: string
  readonly queryId: string
  readonly frameKey: number
  readonly locale: 'en' | 'zh'
  readonly themeMode: IStudioThemeMode
  readonly resolvedTheme: 'dark' | 'light'
  readonly graphHovered: string
  readonly graphSearch: string
  readonly graphKinds: readonly string[]
  readonly graphDepth: number
  readonly tabTransitionTick: number
  readonly agentTrail: readonly string[]
  readonly agentPulse: readonly string[]
  readonly agentFocus: readonly string[]
  readonly agentActivity: readonly IAgentActivityItem[]
  /** Cursor of the hosted agent feed: the last call shown; absent before the first read. */
  readonly agentCursor?: number
  /** Page and selection last told to the agent, as a key; absent before the first report. */
  readonly viewingSent?: string
  /** Latest revisions of a hosted project, newest first; empty in local dev. */
  readonly changes: readonly IProjectChange[]
  /** Catalog revision `changes` was read at; absent until read, or after an undo to read again. */
  readonly changesRev?: number
  readonly writeStatus: IWriteStatus
  readonly pendingWrites: number
  readonly pendingWriteAt: number | undefined
  readonly userName: string
  readonly userEmail: string
  /**
   * Events added through the event adder that have no steps yet, as `<nodeId>:<event>`, so their
   * empty chain row shows until a step is added.
   */
  readonly addedEvents: readonly string[]
  /** Unit kind picked in the Data tab unit creator, one of the `defineXXX` kinds. */
  readonly unitDraftKind: string
  /** Unit id typed in the unit creator; empty until the user types one. */
  readonly unitDraftId: string
  /** Editable `defineXXX` source of the new unit, refilled when the kind or the id changes. */
  readonly unitDraftSource: string
  /**
   * Why the last unit creation failed (bad id or the host's refusal), shown under the creator form;
   * empty while there is nothing to report.
   */
  readonly unitDraftError: string
  /** Key typed in the advanced section dataset editor; empty until the user types one. */
  readonly datasetDraftKey: string
  /** Value typed in the dataset editor for the typed key. */
  readonly datasetDraftValue: string
  /** Text typed in fragment parameter fields and not yet committed, by node, parameter and field. */
  readonly fragmentParamDrafts: Readonly<Record<string, string>>
  /** Text typed in an error boundary field, written when the field is left. */
  readonly boundaryDraft: IBoundaryDraft
  /** Open binding picker: what it writes, the prop it writes and the search text. */
  readonly bindingPicker: IBindingPickerState
  /** Model the data section form builder generates from; empty picks the project's first model. */
  readonly formModel: string
  /** Effect the generated form runs after a valid submit; empty runs none. */
  readonly formSubmitEffect: string
  /** Model fields the last generated form skipped, shown under the form builder. */
  readonly formSkipped: readonly string[]
  /**
   * Text typed in the parts palette search; matched against part id, title, category and
   * description.
   */
  readonly paletteQuery: string
  /** Parts palette filter: every part, recently dragged parts, or starred parts. */
  readonly paletteFilter: IPaletteFilter
  /** Keys of the palette scopes the user closed; every other scope is open. */
  readonly paletteClosed: readonly string[]
  /**
   * Whether the user opened (true) or closed (false) the inner parts of a palette part, by part id.
   * A part with no choice is open when it is used on the path to the selected node.
   */
  readonly paletteParentChoices: Readonly<Record<string, boolean>>
  /** Cell props typed in a custom column, written when the field is left. */
  readonly columnCellDraft: IColumnCellDraft
  /** Header typed in a column, written when the field is left. */
  readonly columnHeaderDraft: IColumnCellDraft
  /** Button label typed in a column, written when either field is left. */
  readonly columnLabelDraft: IColumnLabelDraft
  /** Unit kind picked in the Data tab unit config editor. */
  readonly unitConfigKind: string
  /** Unit picked in the unit config editor; empty picks the first unit of the kind. */
  readonly unitConfigId: string
  /** Config text typed for one unit, shown until another unit is picked. */
  readonly unitConfigDraft: IUnitConfigDraft
  /** How the last unit config save ended, shown beside the config editor's save button. */
  readonly unitConfigMsg: IUnitText
  /**
   * Why the last unit config row form edit was refused (empty or used entry name); empty when none
   * was.
   */
  readonly unitFormError: IUnitText
  /** Text typed into one row form cell, written on blur or submit. */
  readonly unitFormCellDraft: IUnitFormCellDraft
  /** List of a hook unit the row form shows: `args` or `result` (`UnitFormSection`). */
  readonly unitFormSection: string
  /** Text narrowing the messages table to keys or texts that contain it. */
  readonly messageFilter: string
  /** Key typed for a new row of the messages table. */
  readonly messageNewKey: string
  /** Why the last messages table add was refused; empty when it was not. */
  readonly messageError: string
  /** Text typed into a messages table cell and not yet written. */
  readonly messageDraft: IMessageDraft
  /** Toast of the last reported action; cleared when the author dismisses it. */
  readonly toast: IEditorToast
  /** State tab picked in the states editor; ignored once another node is selected. */
  readonly stateTab: IStateTab
  /** Bilingual text typed into one text prop row. */
  readonly propTextDraft: ITextDraft
  /** Bilingual aria-label typed in the accessibility section; `name` is the aria attribute. */
  readonly ariaTextDraft: ITextDraft
  /** Route typed into the page settings route input. */
  readonly pageRouteDraft: IPageRouteDraft
  /** Bilingual page title or description typed into the page settings panel. */
  readonly pageTextDraft: ITextDraft
  /** Value typed into one layout prop row of the page settings panel. */
  readonly layoutParamDraft: ILayoutParamDraft
  /** Actions typed into one store card of the Data tab. */
  readonly storeActionsDraft: IStoreActionsDraft
  /** Request form of the Data tab: the reopened request, or `__new__` for one not saved yet. */
  readonly requestPick: string
  /** Request form: resource id typed; empty means the first resource. */
  readonly requestResource: string
  /** Request form: operation name typed. */
  readonly requestOp: string
  /** Request form: method chosen; empty means `GET`. */
  readonly requestMethod: string
  /** Request form: address typed. */
  readonly requestPath: string
  /** Request form: parameters typed as `id, status`. */
  readonly requestParams: string
  /** Request form: true when the operation is a read. */
  readonly requestRead: boolean
  /** Request form: error of the last refused save; empty when none. */
  readonly requestError: string
  /** True while the save-as-fragment dialog is open. */
  readonly fragmentSaveOpen: boolean
  /** True while the top-bar problems popover is open; a problem jump closes it. */
  readonly problemsOpen: boolean
  /** Overlay node previewed open in the canvas frame only; empty when none is. Nothing is saved. */
  readonly overlayPreview: string
  /** Names and id typed into the save-as-fragment dialog. */
  readonly fragmentDraft: IFragmentDraft
  /** Row keys (`<event>:<step path>`) of the steps whose control-flow area is open. */
  readonly stepMore: readonly string[]
  /** List key (`<event>:<list path>`) of the step list whose step palette is open, if any. */
  readonly stepPalette: string | null
  /** Bilingual text typed into one step text argument. */
  readonly stepTextDraft: ITextDraft
  /** Text typed into one plain step argument input. */
  readonly stepInputDraft: IStepInputDraft
  /** Layer extras fields typed for the selected node. */
  readonly extrasDraft: IExtrasDraft
  /** Add-page form of the top bar; closed and empty until the add-page button opens it. */
  readonly addPage: IAddPageDraft
  /** Prop the asset picker binds an asset on, as typed; starts on `src`. */
  readonly assetPropName: string
  /** Asset hash typed in the asset picker. */
  readonly assetHash: string
  /** Value of each editable theme token, as last typed; starts from `THEME_TOKEN_DEFAULTS`. */
  readonly themeTokens: Readonly<Record<string, string>>
}

/** Initial state of the UI store. */
export const initial: IUiState = {
  tab: 'inspect',
  selectMode: false,
  showGrid: true,
  deviceWidth: 'desktop',
  previewState: '',
  queryKind: 'store',
  queryId: 'filters',
  frameKey: 0,
  locale: 'en',
  themeMode: 'system',
  resolvedTheme: 'dark',
  graphHovered: '',
  graphSearch: '',
  graphKinds: [],
  graphDepth: 1,
  tabTransitionTick: 0,
  agentTrail: [],
  agentPulse: [],
  agentFocus: [],
  agentActivity: [],
  changes: [],
  writeStatus: { phase: 'idle' },
  pendingWrites: 0,
  pendingWriteAt: undefined,
  userName: '',
  userEmail: '',
  addedEvents: [],
  unitDraftKind: 'model',
  unitDraftId: '',
  unitDraftSource: buildDefineTemplate('model', 'new-model'),
  unitDraftError: '',
  datasetDraftKey: '',
  datasetDraftValue: '',
  fragmentParamDrafts: {},
  boundaryDraft: { nodeId: '', field: '', text: '' },
  bindingPicker: { open: false, mode: 'prop', prop: '', search: '', nodeId: '' },
  formModel: '',
  formSubmitEffect: '',
  formSkipped: [],
  paletteQuery: '',
  paletteFilter: 'all',
  paletteClosed: [],
  paletteParentChoices: {},
  columnCellDraft: { nodeId: '', index: -1, text: '' },
  columnHeaderDraft: { nodeId: '', index: -1, text: '' },
  columnLabelDraft: { nodeId: '', index: -1, zh: '', en: '', base: { zh: '', en: '' } },
  unitConfigKind: 'store',
  unitConfigId: '',
  unitConfigDraft: { kind: '', id: '', text: '' },
  unitConfigMsg: { kind: '', id: '', text: '' },
  unitFormError: { kind: '', id: '', text: '' },
  unitFormCellDraft: { kind: '', id: '', index: -1, field: '', text: '' },
  unitFormSection: 'args',
  messageFilter: '',
  messageNewKey: '',
  messageError: '',
  messageDraft: { unitId: '', key: '', lang: '', text: '' },
  toast: { seq: 0, tone: 'ok', message: '' },
  stateTab: { nodeId: '', state: '' },
  propTextDraft: { nodeId: '', name: '', zh: '', en: '', committed: false },
  ariaTextDraft: { nodeId: '', name: '', zh: '', en: '', committed: false },
  pageRouteDraft: { pageId: '', base: '', text: '' },
  pageTextDraft: { nodeId: '', name: '', zh: '', en: '', committed: false },
  layoutParamDraft: { pageId: '', name: '', base: '', text: '' },
  storeActionsDraft: { id: '', base: '', text: '' },
  requestPick: '__new__',
  requestResource: '',
  requestOp: '',
  requestMethod: '',
  requestPath: '',
  requestParams: '',
  requestRead: false,
  requestError: '',
  fragmentSaveOpen: false,
  problemsOpen: false,
  overlayPreview: '',
  fragmentDraft: { zh: '', en: '', id: '', idEdited: false },
  stepMore: [],
  stepPalette: null,
  stepTextDraft: { nodeId: '', name: '', zh: '', en: '', committed: false },
  stepInputDraft: { owner: '', name: '', text: '' },
  extrasDraft: { nodeId: '', fields: {} },
  addPage: { open: false, pageId: '', route: '', title: '', error: '' },
  assetPropName: 'src',
  assetHash: '',
  themeTokens: THEME_TOKEN_DEFAULTS
}

export default defineStore({
  scope: 'app',
  initial: 'initial'
})
