/**
 * Canonical plain-language helpers for Studio palette items, outline badges, and Inspector property
 * labels (`en` & `zh`), delegating part display names directly to `@migaia/part-host`'s single
 * `resolvePartDisplayInfo` resolver.
 */
import { resolvePartDisplayInfo } from '@migaia/part-host'

/** Technical prop identifiers never exposed as user-editable Inspector rows. */
export const HIDDEN_INSPECTOR_PROPS: ReadonlySet<string> = new Set([
  'columns',
  'testId',
  'data-testid',
  'className',
  'contentClassName'
])

/** Human-readable Inspector prop labels `[en, zh]`. */
const PROP_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  align: ['Align', '对齐'],
  alt: ['Alt text', '替代文本'],
  badge: ['Badge', '徽标'],
  checked: ['Checked', '已选中'],
  className: ['Style class', '样式类名'],
  columns: ['Columns', '列配置'],
  contentClassName: ['Content class', '内容样式'],
  description: ['Description', '描述'],
  direction: ['Direction', '方向'],
  disabled: ['Disabled', '禁用'],
  gap: ['Gap', '间距'],
  height: ['Height', '高度'],
  href: ['Link URL', '链接地址'],
  icon: ['Icon', '图标'],
  items: ['Items', '选项列表'],
  justify: ['Justify', '主轴对齐'],
  label: ['Label', '文本'],
  loading: ['Loading', '加载中'],
  locale: ['Locale', '语言'],
  max: ['Maximum', '最大值'],
  min: ['Minimum', '最小值'],
  mode: ['Mode', '模式'],
  name: ['Name', '名称'],
  open: ['Open', '展开'],
  options: ['Options', '可选项'],
  orientation: ['Orientation', '排列方向'],
  placeholder: ['Placeholder', '占位文本'],
  readOnly: ['Read-only', '只读'],
  required: ['Required', '必填'],
  rows: ['Rows', '行数'],
  size: ['Size', '尺寸'],
  src: ['Source URL', '资源地址'],
  step: ['Step', '步长'],
  text: ['Text', '内容'],
  theme: ['Theme', '主题'],
  title: ['Title', '标题'],
  to: ['Target route', '目标路径'],
  type: ['Type', '类型'],
  value: ['Value', '当前值'],
  variant: ['Variant', '样式'],
  width: ['Width', '宽度']
}

/** Resolves a human-readable display name for a part id via `@migaia/part-host`. */
export function humanPartName(
  partId: string,
  rawLabel: string | undefined,
  locale: 'en' | 'zh' = 'en',
  config?: Parameters<typeof resolvePartDisplayInfo>[0]['config']
): string {
  return resolvePartDisplayInfo(
    {
      id: partId,
      ...(rawLabel ? { label: rawLabel } : {}),
      ...(config ? { config } : {})
    },
    locale
  ).label
}

/** Resolves a human-readable Inspector label for a prop identifier in `en` or `zh`. */
export function humanPropLabel(name: string, locale: 'en' | 'zh' = 'en'): string {
  const pair = PROP_LABELS[name]
  if (pair) return locale === 'zh' ? pair[1] : pair[0]
  return name
}
