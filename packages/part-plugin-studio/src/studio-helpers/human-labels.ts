/**
 * Canonical plain-language localization helpers for Studio palette items, outline badges, and
 * Inspector property labels (`en` & `zh`), plus the hidden technical prop set (`testId`).
 */

/** Technical prop identifiers never exposed as user-editable Inspector rows. */
export const HIDDEN_INSPECTOR_PROPS: ReadonlySet<string> = new Set([
  'columns',
  'testId',
  'data-testid',
  'className',
  'contentClassName'
])

/** Chinese human display names for built-in platform parts. */
const ZH_PART_NAMES: Readonly<Record<string, string>> = {
  'shadcn:accordion': '折叠面板',
  'shadcn:alert': '提示条',
  'shadcn:alert-dialog': '确认弹窗',
  'shadcn:aspect-ratio': '比例容器',
  'shadcn:avatar': '头像',
  'shadcn:badge': '徽标',
  'shadcn:breadcrumb': '面包屑',
  'shadcn:button': '按钮',
  'shadcn:calendar': '日历',
  'shadcn:card': '卡片',
  'shadcn:carousel': '轮播',
  'shadcn:checkbox': '复选框',
  'shadcn:collapsible': '可折叠区',
  'shadcn:command': '命令面板',
  'shadcn:context-menu': '右键菜单',
  'shadcn:data-table': '数据表格',
  'shadcn:dialog': '弹窗',
  'shadcn:drawer': '抽屉',
  'shadcn:dropdown-menu': '下拉菜单',
  'shadcn:empty': '空状态',
  'shadcn:field-error': '字段错误',
  'shadcn:form': '表单',
  'shadcn:hover-card': '悬浮卡片',
  'shadcn:input': '输入框',
  'shadcn:input-otp': '验证码输入',
  'shadcn:kbd': '快捷键',
  'shadcn:label': '标签',
  'shadcn:live-region': '播报区域',
  'shadcn:menubar': '菜单栏',
  'shadcn:navigation-menu': '导航菜单',
  'shadcn:pagination': '分页',
  'shadcn:popover': '气泡浮层',
  'shadcn:progress': '进度条',
  'shadcn:radio-group': '单选组',
  'shadcn:resizable': '可调分栏',
  'shadcn:scroll-area': '滚动区域',
  'shadcn:section': '区块',
  'shadcn:select': '下拉选择',
  'shadcn:separator': '分隔线',
  'shadcn:sheet': '侧滑面板',
  'shadcn:skeleton': '骨架屏',
  'shadcn:slider': '滑块',
  'shadcn:spinner': '加载指示器',
  'shadcn:stack': '堆叠容器',
  'shadcn:stat-card': '指标卡片',
  'shadcn:switch': '开关',
  'shadcn:table': '数据表格',
  'shadcn:tabs': '标签页',
  'shadcn:text': '文本',
  'shadcn:textarea': '多行输入',
  'shadcn:toast': '轻提示',
  'shadcn:toggle': '切换按钮',
  'shadcn:toggle-group': '切换按钮组',
  'shadcn:tooltip': '文字提示',
  'layout:flex': '弹性容器',
  'layout:grid': '网格容器',
  'layout:splitter': '分栏容器',
  'layout:stack': '堆叠布局',
  'graphics:backdrop-blur': '背景模糊',
  'graphics:chart-glow': '图表辉光',
  'graphics:dot-grid': '点阵网格',
  'graphics:focus-glow': '聚焦光晕',
  'graphics:gradient-field': '渐变背景',
  'graphics:grain': '颗粒质感',
  'graphics:graph-map': '关系图谱',
  'graphics:graph-map-3d': '三维关系图',
  'graphics:noise-field': '噪点纹理',
  'graphics:orbital-field': '轨道动效',
  'graphics:pivot-glow': '焦点光晕',
  'graphics:pulse': '脉冲动效',
  'graphics:radial-map': '放射图谱',
  'graphics:ripple': '涟漪动效',
  'graphics:scene': '三维场景',
  'graphics:shader': '着色器画布',
  'graphics:sheen': '光泽扫过',
  'graphics:shimmer': '微光骨架',
  'graphics:star-field': '星空背景',
  'graphics:three-scene': '三维舞台',
  'graphics:trail': '轨迹动效',
  'graphics:transition': '过渡动效',
  'graphics:vignette': '暗角滤镜',
  'router:link': '路由链接',
  'router:outlet': '路由视图',
  'dom-button': '交互按钮',
  'stats-card': '统计卡片',
  'crash-box': '容错演示块',
  'ctx-currency-badge': '币种徽标',
  'currency-badge': '币种徽标',
  'order-status-badge': '订单状态徽标',
  'price-tag': '价格标签',
  'ui-lib:price-tag': '价格标签'
}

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

/** Resolves a human-readable display name for a part id in `en` or `zh`. */
export function humanPartName(
  partId: string,
  rawLabel: string | undefined,
  locale: 'en' | 'zh' = 'en'
): string {
  if (locale === 'zh') {
    const mapped = ZH_PART_NAMES[partId]
    if (mapped) return mapped
  }
  if (rawLabel && rawLabel.trim().length > 0 && rawLabel !== partId) return rawLabel
  const colonIdx = partId.indexOf(':')
  const slug = colonIdx >= 0 ? partId.slice(colonIdx + 1) : partId
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
    .join(' ')
}

/** Resolves a human-readable Inspector label for a prop identifier in `en` or `zh`. */
export function humanPropLabel(name: string, locale: 'en' | 'zh' = 'en'): string {
  const pair = PROP_LABELS[name]
  if (pair) return locale === 'zh' ? pair[1] : pair[0]
  return name
}
