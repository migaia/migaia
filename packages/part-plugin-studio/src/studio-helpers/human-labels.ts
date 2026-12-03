/**
 * Canonical plain-language helpers for Studio palette items, outline badges, and Inspector property
 * labels (`en` & `zh`), delegating part display names directly to `@migaia/part-host`'s single
 * `resolvePartDisplayInfo` resolver.
 */
import { DEFAULT_UI_LOCALE, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'

/**
 * Technical prop identifiers never exposed as user-editable Inspector rows. `storageKey` and
 * `trackVar` are filled in by the generator for a resizable layout region.
 */
export const HIDDEN_INSPECTOR_PROPS: ReadonlySet<string> = new Set([
  'columns',
  'testId',
  'data-testid',
  'className',
  'contentClassName',
  'storageKey',
  'trackVar'
])

/** Localized label entry indexed by normalized UI locale (`en` | `zh`). */
type ILocalizedPropLabel = { readonly en: string; readonly zh: string }

/** Human-readable Inspector prop labels indexed by `en` and `zh`. */
const PROP_LABELS: Readonly<Record<string, ILocalizedPropLabel>> = {
  align: { en: 'Align', zh: '对齐' },
  axis: { en: 'Resize direction', zh: '伸缩方向' },
  alt: { en: 'Alt text', zh: '替代文本' },
  badge: { en: 'Badge', zh: '徽标' },
  checked: { en: 'Checked', zh: '已选中' },
  className: { en: 'Style class', zh: '样式类名' },
  columns: { en: 'Columns', zh: '列配置' },
  contentClassName: { en: 'Content class', zh: '内容样式' },
  defaultSize: { en: 'Default size (px)', zh: '默认尺寸（像素）' },
  description: { en: 'Description', zh: '描述' },
  direction: { en: 'Direction', zh: '方向' },
  disabled: { en: 'Disabled', zh: '禁用' },
  edge: { en: 'Splitter side', zh: '分隔条位置' },
  gap: { en: 'Gap', zh: '间距' },
  height: { en: 'Height', zh: '高度' },
  href: { en: 'Link URL', zh: '链接地址' },
  icon: { en: 'Icon', zh: '图标' },
  items: { en: 'Items', zh: '选项列表' },
  justify: { en: 'Justify', zh: '主轴对齐' },
  label: { en: 'Label', zh: '文本' },
  loading: { en: 'Loading', zh: '加载中' },
  locale: { en: 'Locale', zh: '语言' },
  max: { en: 'Maximum', zh: '最大值' },
  maxHeight: { en: 'Maximum height (px)', zh: '最大高度（像素）' },
  maxWidth: { en: 'Maximum width (px)', zh: '最大宽度（像素）' },
  min: { en: 'Minimum', zh: '最小值' },
  minHeight: { en: 'Minimum height (px)', zh: '最小高度（像素）' },
  minWidth: { en: 'Minimum width (px)', zh: '最小宽度（像素）' },
  mode: { en: 'Mode', zh: '模式' },
  name: { en: 'Name', zh: '名称' },
  open: { en: 'Open', zh: '展开' },
  options: { en: 'Options', zh: '可选项' },
  orientation: { en: 'Orientation', zh: '排列方向' },
  padding: { en: 'Padding', zh: '内边距' },
  placeholder: { en: 'Placeholder', zh: '占位文本' },
  readOnly: { en: 'Read-only', zh: '只读' },
  required: { en: 'Required', zh: '必填' },
  rows: { en: 'Rows', zh: '行数' },
  size: { en: 'Size', zh: '尺寸' },
  src: { en: 'Source URL', zh: '资源地址' },
  step: { en: 'Step', zh: '步长' },
  text: { en: 'Text', zh: '内容' },
  theme: { en: 'Theme', zh: '主题' },
  title: { en: 'Title', zh: '标题' },
  to: { en: 'Target route', zh: '目标路径' },
  tooltip: { en: 'Tooltip', zh: '提示文本' },
  type: { en: 'Type', zh: '类型' },
  value: { en: 'Value', zh: '当前值' },
  variant: { en: 'Variant', zh: '样式' },
  width: { en: 'Width', zh: '宽度' },
  wrap: { en: 'Wrap', zh: '换行' }
}

/** Resolves a human-readable display name for a part id via `@migaia/part-host`. */
export function humanPartName(
  partId: string,
  rawLabel: string | undefined,
  locale: string = DEFAULT_UI_LOCALE,
  config?: Parameters<typeof resolvePartDisplayInfo>[0]['config']
): string {
  return resolvePartDisplayInfo(
    {
      id: partId,
      ...(rawLabel ? { label: rawLabel } : {}),
      ...(config ? { config } : {})
    },
    normalizeUiLocale(locale)
  ).label
}

/** Resolves a human-readable Inspector label for a prop identifier in `en` or `zh`. */
export function humanPropLabel(name: string, locale: string = DEFAULT_UI_LOCALE): string {
  const entry = PROP_LABELS[name]
  if (entry) return entry[normalizeUiLocale(locale)]
  return name
}
