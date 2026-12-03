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
 * - `string`: a plain token (dialog name, locale, theme, MIME type);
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
  /** True when the argument holds a list of ids (`invalidate`, `transaction.stores`). */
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
