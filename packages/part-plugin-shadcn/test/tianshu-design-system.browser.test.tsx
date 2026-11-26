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
  TianshuAppShell,
  TianshuAuthSplit,
  TianshuDeliveryPipeline,
  TianshuEventChain,
  TianshuHeaderBar,
  TianshuInspectorSection,
  TianshuMapPanel,
  TianshuPageHead,
  TianshuProjectCard,
  TianshuRailTree,
  TianshuStatStrip
} from '../src/tianshu/index.ts'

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
            navItems: [{ id: 'members', label: '成员与令牌', href: '#members' }]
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
                  { type: 'button', className: 'ts-btn ts-btn-sm ts-btn-primary' },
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

    // Exactly one primary button inside page head.
    expect(head.querySelectorAll('.ts-btn-primary')).toHaveLength(1)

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
})
