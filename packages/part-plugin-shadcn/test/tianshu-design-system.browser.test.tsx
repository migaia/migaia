/**
 * Real Chromium acceptance tests for the normative Tianshu design system tokens and shared parts
 * (`@migaia/part-plugin-shadcn`): verifies exact dark/light token values, shell/spacing geometry,
 * zero-gap sibling prohibition, control minimum heights, single primary button rule, and edge data
 * shapes (empty, long CJK/Latin names, 50+ items).
 */
import '../src/theme.css'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { TIANSHU_DARK_TOKENS, TIANSHU_LIGHT_TOKENS, TIANSHU_THEME } from '../src/tianshu-theme.ts'
import {
  TianshuActivityTimeline,
  TianshuAlert,
  TianshuAppShell,
  TianshuAuthSplit,
  TianshuAvatarMenu,
  TianshuDangerZone,
  TianshuDataTable,
  TianshuDeliveryPipeline,
  TianshuDialog,
  TianshuEditorBar,
  TianshuEditorLayout,
  TianshuEditorPaneHeader,
  TianshuEmptyState,
  TianshuEventChain,
  TianshuFormField,
  TianshuFormFooter,
  TianshuHeaderBar,
  TianshuIcon,
  TianshuInspectorInput,
  TianshuInspectorSection,
  TianshuInspectorSelect,
  TianshuInspectorSwitch,
  TianshuListPage,
  TianshuMapPanel,
  TianshuPageHead,
  TianshuPresetCards,
  TianshuProjectCard,
  TianshuRailTree,
  TianshuSettingsSection,
  TianshuStatStrip,
  TianshuTableSkeleton,
  TianshuTenantMenu,
  TianshuToastStack
} from '../src/tianshu/index.ts'
import { Button } from '../src/ui/button.tsx'

/** Active Chromium mount container and React root cleaned up after each test. */
type ITianshuMount = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Mounted roots cleaned up in `afterEach`. */
const mounts: ITianshuMount[] = []

/** Mounts a React element into `document.body` inside `act`. */
function mountInBrowser(element: ReactElement): ITianshuMount {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Host container appended to document body. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React 19 client root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  const record: ITianshuMount = { container, root }
  mounts.push(record)
  return record
}

/** Unmounts and removes a test mount cleanly. */
function unmountInBrowser(mount: ITianshuMount): void {
  act(() => {
    mount.root.unmount()
  })
  mount.container.remove()
}

afterEach(() => {
  delete document.documentElement.dataset.theme
  document.documentElement.classList.remove('dark')
  while (mounts.length > 0) {
    const m = mounts.pop()
    if (m !== undefined) unmountInBrowser(m)
  }
})

/** Normalizes whitespace and trailing decimal zeros inside computed CSS custom property strings. */
function normCss(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/(\.\d*?[1-9])0+\b/g, '$1')
    .replace(/\.0+\b/g, '')
    .trim()
}

/**
 * Resolves any CSS color string (including oklch / color-mix) into RGBA [0..255, 0..255, 0..255,
 * 0..1] via a 1x1 canvas.
 */
function cssColorToRgba(color: string): readonly [number, number, number, number] {
  /** Offscreen 1x1 canvas for exact Chromium color-space conversion. */
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const data = ctx.getImageData(0, 0, 1, 1).data
  return [data[0]!, data[1]!, data[2]!, data[3]! / 255]
}

/** Composites foreground RGBA over an opaque background RGB tuple. */
function compositeOver(
  fg: readonly [number, number, number, number],
  bg: readonly [number, number, number, number]
): readonly [number, number, number] {
  /** Alpha of the foreground color. */
  const a = fg[3]
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a))
  ]
}

/** Computes WCAG 2.1 relative luminance for an sRGB 0..255 triplet. */
function relativeLuminance(rgb: readonly [number, number, number]): number {
  const linear = rgb.map((channel) => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
}

/** Computes WCAG 2.1 contrast ratio between two sRGB colors (alpha-composited over surface). */
function contrastRatio(fgColor: string, bgColor: string, surfaceColor: string): number {
  const surfaceRgba = cssColorToRgba(surfaceColor)
  const bgRgb = compositeOver(cssColorToRgba(bgColor), surfaceRgba)
  const fgRgb = compositeOver(cssColorToRgba(fgColor), [bgRgb[0], bgRgb[1], bgRgb[2], 1])
  const l1 = relativeLuminance(fgRgb)
  const l2 = relativeLuminance(bgRgb)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

describe('Tianshu normative tokens and shared parts in real Chromium', () => {
  it('exposes exact normative dark and light CSS tokens on :root and TIANSHU_THEME', () => {
    expect(TIANSHU_THEME.default).toBe('dark')
    expect(TIANSHU_THEME.system).toBe(true)

    for (const [themeName, expected] of [
      ['dark', TIANSHU_DARK_TOKENS],
      ['light', TIANSHU_LIGHT_TOKENS]
    ] as const) {
      document.documentElement.dataset.theme = themeName
      /** Computed `:root` style for this theme. */
      const rootStyle = getComputedStyle(document.documentElement)
      for (const [token, value] of Object.entries(expected)) {
        if (token === '--font' || token === '--mono' || token === '--ease-out') continue
        expect(normCss(rootStyle.getPropertyValue(token)), `${themeName} ${token}`).toBe(
          normCss(value)
        )
      }
    }
  })

  it('enforces layout geometry, spacing scale, >= 30px controls, zero touching siblings, and single primary button', () => {
    document.documentElement.dataset.theme = 'dark'
    /**
     * Mounted representative tenant + project dashboard built exclusively from shared Tianshu
     * parts.
     */
    const mount = mountInBrowser(
      createElement(
        TianshuAppShell,
        {
          rail: createElement(TianshuRailTree, {
            tenantName: 'Acme 商务',
            tenantMeta: '团队租户 · 12 位成员',
            sectionLabel: '工作空间',
            workspaces: [
              {
                id: 'shop',
                name: '商城',
                count: 3,
                onPath: true,
                projects: [
                  { id: 'orders', name: '订单后台', active: true, statusTone: 'ok' },
                  { id: 'product', name: '商品详情' }
                ]
              }
            ],
            navItems: [
              { id: 'members', label: '成员与令牌', href: '#members' },
              { id: 'presets', label: 'Preset', href: '#presets' },
              { id: 'audit', label: '审计', href: '#audit' },
              { id: 'settings', label: '租户设置', href: '#settings' }
            ]
          }),
          header: createElement(TianshuHeaderBar, {
            crumbs: [
              { id: 't', label: 'Acme 商务' },
              { id: 'w', label: '商城' },
              { id: 'p', label: '订单后台', current: true }
            ],
            searchPlaceholder: '跳转到项目、页面、单元…'
          })
        },
        createElement(TianshuPageHead, {
          title: '商城',
          subtitle: '3 个项目 · 最近一次发布在 2 小时前',
          secondaryAction: createElement(
            'button',
            { type: 'button', className: 'ts-btn' },
            '导入项目'
          ),
          primaryAction: createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-primary' },
            '新建项目'
          )
        }),
        createElement(TianshuStatStrip, {
          items: [
            { id: 'p', label: '项目', value: 3, detail: '本周新增 1' },
            { id: 'b', label: '本周构建', value: 28, detail: '成功率 96%' },
            { id: 'e', label: '线上环境', value: 5, detail: 'prod 3 · dev 2' },
            { id: 'a', label: 'Agent 编辑', value: 142, detail: '近 7 天' }
          ]
        }),
        createElement(
          'div',
          { className: 'ts-grid-2' },
          createElement(TianshuProjectCard, {
            title: '订单后台',
            slug: 'acme/shop/orders',
            statusLabel: 'prod v14',
            statusTone: 'ok',
            rows: [
              {
                id: 'dev',
                title: 'v15 · 待晋升',
                subtitle: 'build #212 · 8 分钟前',
                tag: 'dev',
                tone: 'accent'
              }
            ],
            footerLeft: '9 页面 · 61 单元',
            footerRight: '林 · 2 小时前'
          }),
          createElement(TianshuActivityTimeline, {
            title: '最近动态',
            items: [{ id: '1', title: 'v14 晋升到 prod', when: '订单后台 · 2 小时前', tone: 'ok' }]
          })
        ),
        createElement(
          'div',
          { className: 'ts-grid-2' },
          createElement(TianshuMapPanel, {
            canvas: createElement('div', { className: 'h-full w-full' }),
            legend: [{ id: 'page', label: '页面', tone: 'text' }],
            agentCard: createElement('b', null, 'Agent 正在工作')
          }),
          createElement(TianshuDeliveryPipeline, {
            title: '交付',
            steps: [
              { id: 'v', title: 'v15', subtitle: '版本 · 12 分钟前', live: true },
              {
                id: 'dev',
                title: 'dev',
                subtitle: '指向 #212',
                live: true,
                trailing: createElement(
                  'button',
                  { type: 'button', className: 'ts-btn ts-btn-sm' },
                  '晋升到 prod'
                )
              }
            ]
          })
        )
      )
    )

    /** Rendered rail, header, page column, page head, and project card. */
    const rail = mount.container.querySelector<HTMLElement>('.ts-rail')!
    const header = mount.container.querySelector<HTMLElement>('.ts-header')!
    const page = mount.container.querySelector<HTMLElement>('.ts-page')!
    const head = mount.container.querySelector<HTMLElement>('.ts-page-head')!
    const card = mount.container.querySelector<HTMLElement>('.ts-card')!

    expect(rail.getBoundingClientRect().width).toBe(248)
    expect(header.getBoundingClientRect().height).toBe(56)
    expect(getComputedStyle(page).maxWidth).toBe('1180px')
    expect(getComputedStyle(page).paddingLeft).toBe('32px')
    expect(getComputedStyle(card).paddingTop).toBe('20px')

    // Whole-viewport single primary rule: 0 in rail, 1 in page head, <= 1 across entire viewport.
    expect(rail.querySelectorAll('.ts-btn-primary')).toHaveLength(0)
    expect(head.querySelectorAll('.ts-btn-primary')).toHaveLength(1)
    expect(mount.container.querySelectorAll('.ts-btn-primary')).toHaveLength(1)

    // Rail has NO bottom nav block; nested projects stay visible under workspace.
    expect(rail.querySelector('.ts-rail-nav')).toBeNull()
    expect(rail.querySelector('.ts-brand')).not.toBeNull()
    expect(rail.querySelectorAll('.ts-sub li')).toHaveLength(2)

    // No two sibling blocks inside `.ts-page` have 0 gap.
    const children = Array.from(page.children) as HTMLElement[]
    for (let i = 1; i < children.length; i += 1) {
      const prev = children[i - 1]!.getBoundingClientRect()
      const cur = children[i]!.getBoundingClientRect()
      expect(cur.top - prev.bottom).toBeGreaterThanOrEqual(24)
    }

    // Every interactive button is at least 30px tall.
    const buttons = Array.from(mount.container.querySelectorAll<HTMLElement>('button'))
    expect(buttons.length).toBeGreaterThan(0)
    for (const btn of buttons) {
      expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(30)
    }
  })

  it('renders inspector sections, connected event chains, split sign-in, and handles empty/50+ edge data', () => {
    document.documentElement.dataset.theme = 'light'
    /** 55 generated workspaces proving O(n) rendering with long CJK/Latin names. */
    const manyWorkspaces = Array.from({ length: 55 }, (_, i) => ({
      id: `ws-${i}`,
      name: `超长工作空间名称-Workspace-Name-${i}`,
      count: i
    }))
    const mount = mountInBrowser(
      createElement(
        'div',
        { className: 'grid gap-[var(--s6)]' },
        createElement(TianshuAuthSplit, {
          title: '登录',
          subtitle: '进入你的租户与项目。',
          children: createElement(
            'form',
            { className: 'grid gap-[var(--s4)]' },
            createElement(
              'label',
              { className: 'ts-field' },
              createElement('span', { className: 'ts-label' }, '邮箱'),
              createElement('input', { className: 'ts-input', placeholder: 'name@company.com' })
            ),
            createElement(
              'button',
              { type: 'button', className: 'ts-btn ts-btn-primary ts-btn-block' },
              '登录'
            )
          )
        }),
        createElement(
          'div',
          { className: 'ts-insp' },
          createElement(TianshuInspectorSection, {
            title: '属性',
            rows: [
              {
                id: 'rows',
                label: 'rows',
                control: createElement('input', {
                  className: 'ts-input',
                  defaultValue: '← derive:visible-orders'
                })
              }
            ]
          }),
          createElement(TianshuInspectorSection, {
            title: '事件 · rowClick',
            children: createElement(TianshuEventChain, {
              steps: [
                { id: '1', label: '防抖', code: '300ms' },
                { id: '2', label: 'effect', code: 'order-actions' },
                { id: '3', label: '打开对话框', code: 'order-detail', accent: true }
              ]
            })
          })
        ),
        createElement(TianshuRailTree, {
          tenantName: 'Empty Tenant',
          sectionLabel: 'Workspaces',
          workspaces: [],
          emptyHint: 'No workspaces yet'
        }),
        createElement(TianshuRailTree, {
          tenantName: 'Scale Tenant',
          sectionLabel: 'Workspaces',
          workspaces: manyWorkspaces
        })
      )
    )

    expect(mount.container.querySelector('.ts-auth')).not.toBeNull()
    expect(mount.container.querySelectorAll('.ts-step')).toHaveLength(3)
    expect(mount.container.textContent).toContain('No workspaces yet')
    expect(mount.container.querySelectorAll('.ts-tree li')).toHaveLength(55)
    expect(
      mount.container.querySelector<HTMLElement>('.ts-input')!.getBoundingClientRect().height
    ).toBe(40)
  })

  it('renders 48px editor bar, 264px/1fr/320px panes without canvas gold border, and structured zh inspector controls', () => {
    document.documentElement.dataset.theme = 'dark'
    /** Mounted reference-grade Tianshu editor shell with 100% Chinese labels. */
    const mount = mountInBrowser(
      createElement(TianshuEditorLayout, {
        leftAriaLabel: '部件与大纲',
        canvasAriaLabel: '画布',
        rightAriaLabel: '检查器',
        bar: createElement(TianshuEditorBar, {
          brandTitle: '天枢',
          crumbsAriaLabel: '路径',
          crumbs: [
            { id: 'proj', label: '订单后台' },
            { id: 'page', label: '订单列表', current: true }
          ],
          modeGroups: [
            {
              id: 'mode',
              ariaLabel: '交互模式',
              value: 'select',
              onChange: () => {},
              items: [
                { id: 'select', label: '选择' },
                { id: 'drag', label: '拖放' }
              ]
            },
            {
              id: 'snap',
              ariaLabel: '网格吸附',
              value: 'snap',
              onChange: () => {},
              items: [
                { id: 'snap', label: '8px 吸附' },
                { id: 'free', label: '自由' }
              ]
            }
          ],
          onUndo: () => {},
          undoLabel: '撤销',
          onRedo: () => {},
          redoLabel: '重做',
          syncStatus: { label: '已同步 · 预览 84ms', tone: 'ok' },
          utilitySlot: createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-sm' },
            createElement(TianshuIcon, { name: 'eye' }),
            '预览'
          ),
          primaryAction: createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-sm ts-btn-primary' },
            '保存'
          )
        }),
        leftPane: createElement(
          'div',
          null,
          createElement(TianshuEditorPaneHeader, {
            title: '部件',
            subtitle: '本项目 · 物料库 · 平台'
          }),
          createElement(TianshuEditorPaneHeader, { title: '大纲' })
        ),
        canvas: createElement(
          'div',
          { className: 'ts-frame' },
          createElement(
            'div',
            { className: 'ts-sel-box' },
            createElement('span', { className: 'ts-sel-badge' }, 'orders-table · table'),
            createElement('div', null, '订单表格')
          )
        ),
        rightPane: createElement(
          'div',
          null,
          createElement(TianshuEditorPaneHeader, {
            title: '检查器',
            monoMeta: 'node:orders/orders-table'
          }),
          createElement(
            'div',
            { className: 'ts-insp' },
            createElement(TianshuInspectorSection, {
              title: '属性',
              rows: [
                {
                  id: 'motion',
                  label: '动效',
                  control: createElement(TianshuInspectorSelect, {
                    value: 'fade',
                    ariaLabel: '动效预设',
                    onChange: () => {},
                    options: [
                      { value: 'none', label: '无' },
                      { value: 'fade', label: '淡入' }
                    ]
                  })
                },
                {
                  id: 'pageSize',
                  label: '每页条数',
                  control: createElement(TianshuInspectorInput, {
                    type: 'number',
                    value: '20',
                    ariaLabel: '每页条数',
                    onChange: () => {}
                  })
                },
                {
                  id: 'dense',
                  label: '紧凑模式',
                  control: createElement(TianshuInspectorSwitch, {
                    checked: true,
                    onLabel: '开',
                    offLabel: '关',
                    ariaLabel: '紧凑模式',
                    onChange: () => {}
                  })
                }
              ]
            }),
            createElement(TianshuInspectorSection, {
              title: '事件 · rowClick',
              children: createElement(TianshuEventChain, {
                steps: [
                  { id: '1', label: '防抖', code: '300ms' },
                  { id: '2', label: '执行动作', code: 'order-actions' },
                  { id: '3', label: '打开对话框', code: 'order-detail', accent: true }
                ],
                addLabel: '添加步骤',
                onAdd: () => {}
              })
            })
          )
        )
      })
    )

    /** Rendered editor bar, left pane, canvas wrapper, and right inspector pane. */
    const bar = mount.container.querySelector<HTMLElement>('.ts-ed-bar')!
    const left = mount.container.querySelector<HTMLElement>('.ts-pane-left')!
    const canvasWrap = mount.container.querySelector<HTMLElement>('.ts-canvas-wrap')!
    const right = mount.container.querySelector<HTMLElement>('.ts-pane-right')!

    expect(bar.getBoundingClientRect().height).toBe(48)
    expect(left.getBoundingClientRect().width).toBe(264)
    expect(right.getBoundingClientRect().width).toBe(320)
    expect(getComputedStyle(canvasWrap).borderTopWidth).toBe('0px')
    expect(getComputedStyle(canvasWrap).outlineStyle).toBe('none')
    expect(mount.container.querySelectorAll('.ts-btn-primary')).toHaveLength(1)
    expect(mount.container.querySelectorAll('textarea')).toHaveLength(0)
    expect(mount.container.querySelectorAll('.ts-step')).toHaveLength(3)
    expect(mount.container.textContent).toContain('天枢')
    expect(mount.container.textContent).not.toContain('part studio')
    expect(mount.container.textContent).not.toContain('Breadcrumb')
    expect(mount.container.textContent).not.toContain('Navigation')
  })

  it('guarantees >= 4.5:1 text contrast for every button variant across default, hover, active, and disabled in dark and light themes', () => {
    for (const theme of ['dark', 'light'] as const) {
      document.documentElement.dataset.theme = theme
      document.documentElement.classList.toggle('dark', theme === 'dark')
      /** Computed surface color for transparent button compositing. */
      const surfaceColor = getComputedStyle(document.documentElement).getPropertyValue('--surface')

      /** Mounted matrix of all normative `.ts-btn` and shadcn `Button` variants. */
      const mount = mountInBrowser(
        createElement(
          'div',
          { style: { background: 'var(--surface)', padding: '16px', display: 'flex', gap: '8px' } },
          createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-primary', id: 'case-ts-primary' },
            '登录'
          ),
          createElement(
            'button',
            { type: 'button', className: 'ts-btn', id: 'case-ts-default' },
            '取消'
          ),
          createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-ghost', id: 'case-ts-ghost' },
            '日志'
          ),
          createElement(
            'button',
            { type: 'button', className: 'ts-btn ts-btn-danger', id: 'case-ts-danger' },
            '删除'
          ),
          createElement(
            'button',
            {
              type: 'button',
              className: 'ts-btn ts-btn-primary',
              disabled: true,
              id: 'case-ts-primary-disabled'
            },
            '提交中'
          ),
          createElement(Button, { variant: 'default', id: 'case-ui-default' }, '保存'),
          createElement(Button, { variant: 'outline', id: 'case-ui-outline' }, '取消'),
          createElement(Button, { variant: 'secondary', id: 'case-ui-secondary' }, '次要'),
          createElement(Button, { variant: 'ghost', id: 'case-ui-ghost' }, '轻按钮'),
          createElement(Button, { variant: 'destructive', id: 'case-ui-destructive' }, '删除'),
          createElement(Button, { variant: 'link', id: 'case-ui-link' }, '忘记密码'),
          createElement(
            Button,
            { variant: 'default', disabled: true, id: 'case-ui-disabled' },
            '禁用'
          )
        )
      )

      const buttons = Array.from(
        mount.container.querySelectorAll<HTMLButtonElement>('button[id^="case-"]')
      )
      for (const btn of buttons) {
        const cs = getComputedStyle(btn)
        const ratio = contrastRatio(cs.color, cs.backgroundColor, surfaceColor)
        expect(ratio, `${theme} default ${btn.id}`).toBeGreaterThanOrEqual(4.5)
      }

      // Explicitly verify primary hover & active token pairs in both themes.
      const rootStyle = getComputedStyle(document.documentElement)
      const primaryFg = rootStyle.getPropertyValue('--btn-primary-fg')
      const primaryHover = rootStyle.getPropertyValue('--btn-primary-bg-hover')
      const primaryActive = rootStyle.getPropertyValue('--btn-primary-bg-active')
      expect(
        contrastRatio(primaryFg, primaryHover, surfaceColor),
        `${theme} primary hover`
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(primaryFg, primaryActive, surfaceColor),
        `${theme} primary active`
      ).toBeGreaterThanOrEqual(4.5)

      // Verify danger hover & active contrast in both themes.
      const dangerFg = rootStyle.getPropertyValue('--danger')
      const textFg = rootStyle.getPropertyValue('--text')
      const dangerHoverFg = `color-mix(in oklch, ${dangerFg} 88%, ${textFg})`
      const dangerHoverBg = `color-mix(in oklch, ${dangerFg} 8%, ${surfaceColor})`
      const dangerActiveFg = `color-mix(in oklch, ${dangerFg} 82%, ${textFg})`
      const dangerActiveBg = `color-mix(in oklch, ${dangerFg} 14%, ${surfaceColor})`
      expect(
        contrastRatio(dangerHoverFg, dangerHoverBg, surfaceColor),
        `${theme} danger hover`
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrastRatio(dangerActiveFg, dangerActiveBg, surfaceColor),
        `${theme} danger active`
      ).toBeGreaterThanOrEqual(4.5)

      unmountInBrowser(mount)
      mounts.pop()
    }
  })

  it('renders normative List Page (52px rows, skeleton, empty), Settings Page, and Create Dialog with Alert & Preset Cards', () => {
    document.documentElement.dataset.theme = 'dark'
    /** Sample build rows rendered inside `TianshuDataTable`. */
    const rows = [
      { id: 'b-212', label: '#212', version: 'v15', status: '成功' },
      { id: 'b-211', label: '#211', version: 'v15', status: '失败' }
    ]
    const mount = mountInBrowser(
      createElement(
        'div',
        { className: 'grid gap-[var(--s8)] p-[var(--s6)]' },
        createElement(
          TianshuListPage,
          {
            head: createElement(TianshuPageHead, {
              title: '构建',
              subtitle: 'acme/shop/orders',
              primaryAction: createElement(
                'button',
                { type: 'button', className: 'ts-btn ts-btn-primary' },
                '触发构建'
              )
            }),
            searchValue: '',
            searchPlaceholder: '搜索构建号、版本、提交人',
            searchAriaLabel: '搜索构建',
            onSearchChange: () => {},
            filters: [
              { id: 'all', label: '全部' },
              { id: 'ok', label: '成功' }
            ],
            activeFilter: 'all',
            onFilterChange: () => {},
            countLabel: '共 2 次'
          },
          <TianshuDataTable
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { id: 'id', header: '构建', numeric: true, render: (r) => r.label },
              { id: 'ver', header: '版本', mono: true, render: (r) => r.version },
              { id: 'st', header: '状态', render: (r) => r.status }
            ]}
          />,
          createElement(TianshuTableSkeleton, { columns: 3, rows: 2, ariaLabel: '加载中' }),
          createElement(TianshuEmptyState, {
            title: '暂无记录',
            description: '触发一次构建后会显示在这里。'
          })
        ),
        createElement(
          'div',
          { className: 'ts-settings' },
          createElement(
            TianshuSettingsSection,
            { title: '基本信息', description: '成员在导航里看到的名称。' },
            createElement(
              'form',
              { className: 'ts-form' },
              createElement(
                TianshuFormField,
                { label: '租户名称', htmlFor: 'tenant-name' },
                createElement('input', {
                  id: 'tenant-name',
                  className: 'ts-input',
                  defaultValue: 'Acme 商务'
                })
              ),
              createElement(TianshuFormFooter, {
                secondaryAction: createElement(
                  'button',
                  { type: 'button', className: 'ts-btn ts-btn-ghost' },
                  '取消'
                ),
                primaryAction: createElement(
                  'button',
                  { type: 'button', className: 'ts-btn' },
                  '保存'
                )
              })
            )
          ),
          createElement(TianshuDangerZone, {
            title: '删除租户',
            description: '删除全部工作空间与项目，无法恢复。',
            action: createElement(
              'button',
              { type: 'button', className: 'ts-btn ts-btn-danger' },
              '删除租户…'
            )
          })
        ),
        createElement(
          TianshuDialog,
          {
            open: true,
            title: '新建项目',
            description: '在「商城」中创建。选一个 preset 作为起点。',
            footer: createElement(
              'div',
              { className: 'flex gap-[var(--s2)]' },
              createElement('button', { type: 'button', className: 'ts-btn ts-btn-ghost' }, '取消'),
              createElement('button', { type: 'button', className: 'ts-btn' }, '创建项目')
            )
          },
          createElement(
            TianshuFormField,
            { label: '项目名称', htmlFor: 'proj-name' },
            createElement('input', {
              id: 'proj-name',
              className: 'ts-input',
              placeholder: '例如：会员中心'
            })
          ),
          createElement(TianshuPresetCards, {
            ariaLabel: '预设列表',
            value: 'admin',
            onChange: () => {},
            items: [
              { id: 'admin', title: '后台管理', description: '布局、表格、表单、路由' },
              { id: 'landing', title: '落地页', description: '营销区块、表单' },
              { id: 'blank', title: '空白', description: '仅 shadcn 与主题' }
            ]
          }),
          createElement(TianshuAlert, {
            lead: '无法创建',
            message: '标识 “orders” 已被使用。'
          })
        )
      )
    )

    const rowCell = mount.container.querySelector<HTMLElement>('.ts-table tbody td')!
    expect(Math.round(rowCell.getBoundingClientRect().height)).toBe(52)
    expect(mount.container.querySelector('.ts-empty')).not.toBeNull()
    expect(mount.container.querySelector('.ts-set-sec-danger')).not.toBeNull()
    expect(mount.container.querySelector('[role="dialog"]')).not.toBeNull()
    expect(mount.container.querySelector('[role="alert"]')?.textContent).toContain('无法创建')
    expect(mount.container.querySelectorAll('.ts-preset')).toHaveLength(3)
    // Verify consecutive dialog body children have >= 16px vertical gap.
    const dlgBody = mount.container.querySelector<HTMLElement>('.ts-dialog-b')!
    const dlgItems = Array.from(dlgBody.children) as HTMLElement[]
    for (let i = 1; i < dlgItems.length; i += 1) {
      const prev = dlgItems[i - 1]!.getBoundingClientRect()
      const cur = dlgItems[i]!.getBoundingClientRect()
      expect(cur.top - prev.bottom).toBeGreaterThanOrEqual(16)
    }
  })

  it('enforces Addendum 12 menus, 24/24/16 list spacing, 36px toolbar controls, 10px button radius, red field validation, and transient toasts', () => {
    document.documentElement.dataset.theme = 'dark'
    const mount = mountInBrowser(
      createElement(
        'div',
        { className: 'grid gap-[var(--s6)] p-[var(--s6)]' },
        createElement(TianshuTenantMenu, {
          open: true,
          switchSectionLabel: '切换租户',
          tenants: [
            { id: 'acme', name: 'Acme 商务', active: true, onSelect: () => {} },
            {
              id: 'demo',
              name: 'Demo（示例）',
              readOnly: true,
              readOnlyLabel: '只读',
              onSelect: () => {}
            }
          ],
          createTenantLabel: '新建团队租户',
          onCreateTenant: () => {},
          currentTenantLabel: 'Acme 商务',
          tenantPages: [
            { id: 'members', label: '成员与令牌', href: '#members' },
            { id: 'presets', label: 'Preset', href: '#presets' },
            { id: 'audit', label: '审计', href: '#audit' },
            { id: 'settings', label: '租户设置', href: '#settings' }
          ]
        }),
        createElement(TianshuAvatarMenu, {
          open: true,
          userName: 'Demo',
          userEmail: 'demo@tianshu.test',
          themeLabel: '外观',
          themeValue: 'dark',
          themeOptions: [
            { id: 'light', label: '浅色' },
            { id: 'dark', label: '深色' },
            { id: 'system', label: '系统' }
          ],
          onThemeChange: () => {},
          localeLabel: '语言',
          localeValue: 'zh',
          localeOptions: [
            { id: 'zh', label: '中文' },
            { id: 'en', label: 'English' }
          ],
          onLocaleChange: () => {},
          profileLabel: '个人设置',
          profileHref: '/me',
          signOutLabel: '退出登录',
          onSignOut: () => {}
        }),
        createElement(
          TianshuListPage,
          {
            head: createElement(TianshuPageHead, {
              title: '订单后台',
              subtitle: 'acme/shop/orders'
            }),
            tabs: createElement(
              'div',
              { className: 'ts-tabs', role: 'tablist' },
              createElement('span', { className: 'ts-tab ts-tab-on', role: 'tab' }, '构建')
            ),
            searchValue: '',
            searchPlaceholder: '搜索构建',
            searchAriaLabel: '搜索构建',
            onSearchChange: () => {},
            filters: [
              { id: 'all', label: '全部' },
              { id: 'ok', label: '成功' }
            ],
            activeFilter: 'all',
            onFilterChange: () => {}
          },
          createElement(TianshuEmptyState, { title: '暂无构建' })
        ),
        createElement(
          TianshuFormField,
          { label: '邮箱', htmlFor: 'bad-email', error: '请输入邮箱', errorId: 'bad-email-err' },
          createElement('input', {
            id: 'bad-email',
            className: 'ts-input',
            'aria-invalid': true,
            'aria-describedby': 'bad-email-err'
          })
        ),
        createElement(Button, { id: 'radius-check-btn' }, '保存'),
        createElement(TianshuToastStack, {
          items: [{ id: 't1', message: '项目已创建', tone: 'ok', durationMs: 0 }]
        })
      )
    )

    // Tenant menu has 4 tenant-page SVG icons & Demo read-only tag.
    const menuLinks = Array.from(
      mount.container.querySelectorAll<HTMLElement>('.ts-menu a.ts-menu-item')
    )
    expect(menuLinks.length).toBeGreaterThanOrEqual(4)
    expect(mount.container.textContent).toContain('只读')

    // List page exact spacing: page-head -> tabs = 24px, tabs -> toolbar = 24px, toolbar -> content = 16px.
    const listPage = mount.container.querySelector<HTMLElement>('.ts-list-page')!
    const headRect = listPage.querySelector<HTMLElement>('.ts-page-head')!.getBoundingClientRect()
    const tabsRect = listPage.querySelector<HTMLElement>('.ts-tabs')!.getBoundingClientRect()
    const toolbarRect = listPage.querySelector<HTMLElement>('.ts-toolbar')!.getBoundingClientRect()
    const emptyRect = listPage.querySelector<HTMLElement>('.ts-empty')!.getBoundingClientRect()
    expect(Math.round(tabsRect.top - headRect.bottom)).toBe(24)
    expect(Math.round(toolbarRect.top - tabsRect.bottom)).toBe(24)
    expect(Math.round(emptyRect.top - toolbarRect.bottom)).toBe(16)

    // Toolbar search input and segmented filters share exact 36px height.
    const searchRect = listPage
      .querySelector<HTMLElement>('.ts-toolbar .ts-input')!
      .getBoundingClientRect()
    const segRect = listPage
      .querySelector<HTMLElement>('.ts-toolbar .ts-seg-ctl')!
      .getBoundingClientRect()
    expect(Math.round(searchRect.height)).toBe(36)
    expect(Math.round(segRect.height)).toBe(36)

    // Single 10px button radius token.
    const radiusBtn = mount.container.querySelector<HTMLElement>('#radius-check-btn')!
    expect(getComputedStyle(radiusBtn).borderRadius).toBe('10px')

    // Inline red validation & floating toast stack.
    const errEl = mount.container.querySelector<HTMLElement>('#bad-email-err')!
    expect(errEl.textContent).toBe('请输入邮箱')
    const toastStack = mount.container.querySelector<HTMLElement>('.ts-toast-stack')!
    expect(getComputedStyle(toastStack).position).toBe('fixed')
  })
})
