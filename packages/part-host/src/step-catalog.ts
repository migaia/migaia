/**
 * Event-chain step catalog: the single list of step types (`IStep`) with localized titles and
 * descriptions and typed arguments. The editor's step palette and argument forms, `partom graph
 * steps` and MCP `catalog_steps` all read this list; no other list of step types exists.
 */
/** Title or description of a step type in both editor languages. */
export type IStepText = { readonly zh: string; readonly en: string }

/**
 * How a step argument is edited:
 *
 * - `effect`, `resource`, `store`: a project unit id (`multiple` for a list);
 * - `store-path`: a field of the store chosen in the sibling `store` argument;
 * - `value`: any JSON value or binding (`$event`, store reads);
 * - `text`: a message, zh and en side by side, written as `{ $t }`;
 * - `string`: a plain token (dialog name, locale, theme, MIME type, form field name);
 * - `route`: a route path;
 * - `enum`: one of `options`;
 * - `boolean`, `number`;
 * - `steps`: a nested step list, edited with the same row editor;
 * - `condition`: a `when` condition.
 */
export const StepArgKind = {
  effect: 'effect',
  resource: 'resource',
  store: 'store',
  'store-path': 'store-path',
  value: 'value',
  text: 'text',
  string: 'string',
  route: 'route',
  enum: 'enum',
  boolean: 'boolean',
  number: 'number',
  steps: 'steps',
  condition: 'condition'
} as const

export type StepArgKind = keyof typeof StepArgKind

/** One typed argument of a step type. */
export type IStepArgSpec = {
  /** Metadata key of the argument; a nested key is a dotted path such as `set.store`. */
  readonly name: string
  readonly kind: StepArgKind
  readonly required?: boolean
  /** True when the argument holds a list (`invalidate`, `transaction.stores`, `validateForm`). */
  readonly multiple?: boolean
  /** Allowed values of an `enum` argument. */
  readonly options?: readonly string[]
  /** Value the editor writes when it adds the step. */
  readonly default?: unknown
}

/** Catalog entry of one step type. */
export type IStepCatalogEntry = {
  readonly title: IStepText
  readonly description: IStepText
  readonly args: readonly IStepArgSpec[]
}

/**
 * Every step type of `IStep`, in palette order. The keys are the step discriminants; a type test
 * proves each `IStep` member has an entry.
 */
export const STEP_CATALOG = {
  effect: {
    title: { zh: '运行副作用', en: 'Run effect' },
    description: { zh: '调用项目中的一个副作用函数。', en: 'Calls one effect of the project.' },
    args: [
      { name: 'effect', kind: 'effect', required: true },
      { name: 'args', kind: 'value' }
    ]
  },
  set: {
    title: { zh: '设置状态', en: 'Set state' },
    description: { zh: '把一个值写入状态的某个字段。', en: 'Writes one value into a store field.' },
    args: [
      { name: 'set.store', kind: 'store', required: true },
      { name: 'set.select', kind: 'store-path', required: true },
      { name: 'value', kind: 'value' }
    ]
  },
  patch: {
    title: { zh: '修补状态', en: 'Patch state' },
    description: {
      zh: '对状态应用一组修补操作。',
      en: 'Applies a list of patch operations to a store.'
    },
    args: [
      { name: 'patch.store', kind: 'store', required: true },
      { name: 'patch.ops', kind: 'value', required: true, default: [] }
    ]
  },
  dispatch: {
    title: { zh: '派发动作', en: 'Dispatch action' },
    description: { zh: '向状态派发一个命名动作。', en: 'Dispatches a named action to a store.' },
    args: [
      { name: 'dispatch.store', kind: 'store', required: true },
      { name: 'dispatch.type', kind: 'string', required: true },
      { name: 'payload', kind: 'value' }
    ]
  },
  resource: {
    title: { zh: '调用资源', en: 'Call resource' },
    description: {
      zh: '调用资源的一个操作并取得结果。',
      en: 'Calls one resource operation and yields its result.'
    },
    args: [
      { name: 'resource', kind: 'resource', required: true },
      { name: 'args', kind: 'value' }
    ]
  },
  invalidate: {
    title: { zh: '刷新资源缓存', en: 'Invalidate resources' },
    description: {
      zh: '让所列资源的缓存失效并重新获取。',
      en: 'Invalidates the cache of the listed resources.'
    },
    args: [{ name: 'invalidate', kind: 'resource', required: true, multiple: true, default: [] }]
  },
  dialog: {
    title: { zh: '打开对话框', en: 'Open dialog' },
    description: {
      zh: '打开应用对话框并等待用户确认或取消。',
      en: 'Opens an app dialog and waits for confirm or cancel.'
    },
    args: [
      { name: 'dialog', kind: 'string', required: true, default: 'confirm' },
      { name: 'title', kind: 'text' },
      { name: 'message', kind: 'text' },
      { name: 'confirmLabel', kind: 'text' },
      { name: 'cancelLabel', kind: 'text' },
      { name: 'args', kind: 'value' }
    ]
  },
  locale: {
    title: { zh: '切换语言', en: 'Switch locale' },
    description: { zh: '切换界面语言。', en: 'Switches the interface locale.' },
    args: [{ name: 'locale', kind: 'string', required: true }]
  },
  theme: {
    title: { zh: '切换主题', en: 'Switch theme' },
    description: { zh: '切换界面主题或明暗模式。', en: 'Switches the theme or color mode.' },
    args: [{ name: 'theme', kind: 'string', required: true }]
  },
  title: {
    title: { zh: '设置标题', en: 'Set title' },
    description: { zh: '设置浏览器标签页标题。', en: 'Sets the document title.' },
    args: [{ name: 'title', kind: 'text', required: true }]
  },
  clipboard: {
    title: { zh: '剪贴板', en: 'Clipboard' },
    description: { zh: '写入或读取剪贴板文本。', en: 'Writes or reads clipboard text.' },
    args: [
      { name: 'clipboard.write', kind: 'value' },
      { name: 'clipboard.read', kind: 'boolean' }
    ]
  },
  scrollTo: {
    title: { zh: '滚动到位置', en: 'Scroll to' },
    description: { zh: '把页面滚动到指定位置。', en: 'Scrolls the page to a position.' },
    args: [
      { name: 'scrollTo.top', kind: 'number' },
      { name: 'scrollTo.left', kind: 'number' },
      { name: 'scrollTo.behavior', kind: 'enum', options: ['auto', 'smooth'] }
    ]
  },
  navigate: {
    title: { zh: '跳转页面', en: 'Navigate' },
    description: { zh: '跳转到应用内的一个路由。', en: 'Navigates to a route of the app.' },
    args: [
      { name: 'navigate', kind: 'route', required: true, default: '/' },
      { name: 'replace', kind: 'boolean' },
      { name: 'query', kind: 'value' },
      { name: 'scroll', kind: 'enum', options: ['top', 'preserve', 'none'] }
    ]
  },
  download: {
    title: { zh: '下载文件', en: 'Download file' },
    description: {
      zh: '从链接、数据或资源下载一个文件。',
      en: 'Downloads a file from a URL, data or a resource.'
    },
    args: [
      { name: 'download.filename', kind: 'value', required: true, default: 'download' },
      { name: 'download.url', kind: 'value' },
      { name: 'download.data', kind: 'value' },
      { name: 'download.resource', kind: 'resource' },
      { name: 'download.args', kind: 'value' },
      { name: 'download.mimeType', kind: 'string' }
    ]
  },
  submitForm: {
    title: { zh: '提交表单', en: 'Submit form' },
    description: { zh: '校验并提交最近的表单。', en: 'Validates and submits the nearest form.' },
    args: []
  },
  validateForm: {
    title: { zh: '校验字段', en: 'Validate fields' },
    description: {
      zh: '只校验最近表单中列出的字段，显示它们的错误并聚焦第一个出错的字段；结果可用于决定是否进入下一步。',
      en: 'Validates only the listed fields of the nearest form, shows their errors and focuses the first invalid one; the result can gate the next step.'
    },
    args: [{ name: 'validateForm', kind: 'string', required: true, multiple: true, default: [] }]
  },
  setField: {
    title: { zh: '设置字段', en: 'Set field' },
    description: {
      zh: '把一个值写入最近表单的某个字段；可选择在用户改过该字段后不再覆盖。',
      en: 'Writes a value into one field of the nearest form; optionally stops once the user has edited that field.'
    },
    args: [
      { name: 'setField.field', kind: 'string', required: true },
      { name: 'setField.value', kind: 'value', required: true },
      { name: 'setField.onlyIfPristine', kind: 'boolean' }
    ]
  },
  all: {
    title: { zh: '并行执行', en: 'Run in parallel' },
    description: {
      zh: '同时执行一组步骤并等待全部完成。',
      en: 'Runs a list of steps at once and waits for all.'
    },
    args: [{ name: 'all', kind: 'steps', required: true, default: [] }]
  },
  transaction: {
    title: { zh: '事务', en: 'Transaction' },
    description: {
      zh: '在一个事务中执行步骤，失败时回滚所列状态。',
      en: 'Runs steps in one transaction and rolls back the listed stores on failure.'
    },
    args: [
      { name: 'transaction.stores', kind: 'store', required: true, multiple: true, default: [] },
      { name: 'transaction.steps', kind: 'steps', required: true, default: [] }
    ]
  }
} as const satisfies Readonly<Record<string, IStepCatalogEntry>>

/** One step type of the catalog (an `IStep` discriminant). */
export type IStepType = keyof typeof STEP_CATALOG

/** Catalog listing for agents: `{ steps: [{ type, title, description, args }] }` in palette order. */
export function listStepCatalog(): {
  readonly steps: readonly (IStepCatalogEntry & { readonly type: IStepType })[]
} {
  /** Listed entries. */
  const steps: (IStepCatalogEntry & { readonly type: IStepType })[] = []
  for (const type of Object.keys(STEP_CATALOG) as IStepType[])
    steps.push({ type, ...STEP_CATALOG[type] })
  return { steps }
}

/**
 * Localized label of every step argument name, shown next to its control in the step forms instead
 * of the metadata key. Keyed by argument name, so an argument shared by several step types (`args`,
 * `title`) has one label. A catalog test keeps the keys equal to the argument names in use.
 */
export const STEP_ARG_LABELS = {
  effect: { zh: '副作用', en: 'Effect' },
  args: { zh: '参数', en: 'Arguments' },
  'set.store': { zh: '状态仓库', en: 'Store' },
  'set.select': { zh: '字段', en: 'Field' },
  value: { zh: '值', en: 'Value' },
  'patch.store': { zh: '状态仓库', en: 'Store' },
  'patch.ops': { zh: '修补操作', en: 'Patch operations' },
  'dispatch.store': { zh: '状态仓库', en: 'Store' },
  'dispatch.type': { zh: '动作类型', en: 'Action type' },
  payload: { zh: '动作数据', en: 'Payload' },
  resource: { zh: '资源', en: 'Resource' },
  invalidate: { zh: '要刷新的资源', en: 'Resources to refresh' },
  dialog: { zh: '对话框类型', en: 'Dialog kind' },
  title: { zh: '标题', en: 'Title' },
  message: { zh: '正文', en: 'Message' },
  confirmLabel: { zh: '确认按钮文字', en: 'Confirm label' },
  cancelLabel: { zh: '取消按钮文字', en: 'Cancel label' },
  locale: { zh: '语言', en: 'Locale' },
  theme: { zh: '主题', en: 'Theme' },
  'clipboard.write': { zh: '写入内容', en: 'Text to write' },
  'clipboard.read': { zh: '读取剪贴板', en: 'Read clipboard' },
  'scrollTo.top': { zh: '纵向位置', en: 'Top' },
  'scrollTo.left': { zh: '横向位置', en: 'Left' },
  'scrollTo.behavior': { zh: '滚动方式', en: 'Behavior' },
  navigate: { zh: '目标路由', en: 'Route' },
  replace: { zh: '替换当前记录', en: 'Replace history entry' },
  query: { zh: '查询参数', en: 'Query' },
  scroll: { zh: '滚动位置', en: 'Scroll' },
  'download.url': { zh: '下载地址', en: 'URL' },
  'download.data': { zh: '文件内容', en: 'Data' },
  'download.resource': { zh: '数据资源', en: 'Resource' },
  'download.args': { zh: '资源参数', en: 'Resource arguments' },
  'download.filename': { zh: '文件名', en: 'File name' },
  'download.mimeType': { zh: '文件类型', en: 'MIME type' },
  validateForm: { zh: '要校验的字段', en: 'Fields to validate' },
  'setField.field': { zh: '字段', en: 'Field' },
  'setField.value': { zh: '值', en: 'Value' },
  'setField.onlyIfPristine': { zh: '仅在用户未修改时写入', en: 'Only if not edited by the user' },
  all: { zh: '并行步骤', en: 'Parallel steps' },
  'transaction.stores': { zh: '参与的状态仓库', en: 'Stores' },
  'transaction.steps': { zh: '事务步骤', en: 'Steps' }
} as const satisfies Readonly<Record<string, IStepText>>

/**
 * Localized label of every option of an `enum` step argument, keyed by argument name and then by
 * the stored option value. The value is what metadata stores; the label is what the step form
 * shows.
 */
export const STEP_ARG_OPTION_LABELS = {
  scroll: {
    top: { zh: '回到顶部', en: 'Back to top' },
    preserve: { zh: '保持位置', en: 'Keep position' },
    none: { zh: '不滚动', en: 'Do not scroll' }
  },
  'scrollTo.behavior': {
    auto: { zh: '立即', en: 'Instant' },
    smooth: { zh: '平滑', en: 'Smooth' }
  }
} as const satisfies Readonly<Record<string, Readonly<Record<string, IStepText>>>>
