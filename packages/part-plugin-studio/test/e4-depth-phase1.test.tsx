/**
 * Unit regression tests for outline node identity, ordered inspector sections, canvas toolbar
 * actions, top-bar tooltip coverage, token-based layout and responsive overrides, capability-driven
 * interaction states, and bilingual message resolution.
 */
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  applyBaseLayoutClassName,
  applyInsertNode,
  applyResponsiveLayoutPatch,
  extractThemeSpacingTokens,
  readNodeLayoutView,
  resolveDerivedAriaRole,
  resolveI18nField,
  resolveSupportedStates,
  StudioA11yEditor,
  StudioCanvas,
  StudioInspectorSection,
  StudioLayoutEditor,
  StudioOutline,
  StudioStateEditor,
  type INode,
  type IPage,
  type IUnit
} from '../src/runtime-entry.ts'
import { StudioEditorBar } from '../src/parts/editor-bar/index.tsx'

/** Minimal theme unit exposing `--s*` spacing tokens. */
const THEME_UNIT: IUnit = {
  kind: 'theme',
  id: 'tianshu',
  path: 'themes/tianshu.ts',
  config: {
    default: 'dark',
    tokens: {
      dark: {
        '--s1': '4px',
        '--s2': '8px',
        '--s4': '16px',
        '--s6': '24px',
        '--s8': '32px'
      }
    }
  }
}

/** Minimal messages unit exposing bilingual `zh`/`en` catalogs. */
const MESSAGES_UNIT: IUnit = {
  kind: 'messages',
  id: 'common',
  path: 'messages/common.ts',
  config: {
    locales: {
      en: { 'orders.reload': 'Reload' },
      zh: { 'orders.reload': '刷新' }
    }
  }
}

/** Minimal button part unit used to verify outline node identity and capability derivation. */
const BUTTON_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:button',
  path: 'parts/button.tsx',
  config: {
    props: { label: 'string', variant: 'string', disabled: 'boolean' },
    events: ['press'],
    editor: { title: { zh: '按钮', en: 'Button' } }
  }
}

/** Minimal stack container unit. */
const STACK_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:stack',
  path: 'parts/stack.tsx',
  config: {
    container: true,
    props: { direction: 'string', gap: 'string', align: 'string' },
    events: [],
    editor: {
      title: { zh: '堆叠布局', en: 'Stack' },
      examples: [{ direction: 'row', gap: '2', align: 'center' }]
    }
  }
}

describe('Studio E4 Phase 1 workbench depth controls', () => {
  it('renders every outline row with unique node id in code style plus localized part type', () => {
    const page: IPage = {
      id: 'orders',
      root: {
        id: 'layout',
        part: 'shadcn:stack',
        children: [
          { id: 'reload', part: 'shadcn:button' },
          { id: 'show-paid', part: 'shadcn:button' }
        ]
      }
    }
    const html = renderToStaticMarkup(
      createElement(StudioOutline, {
        page,
        units: [STACK_UNIT, BUTTON_UNIT],
        locale: 'zh'
      })
    )
    expect(html).toContain('<code class="truncate font-mono text-[11px]">reload</code>')
    expect(html).toContain('<code class="truncate font-mono text-[11px]">show-paid</code>')
    expect(html).toContain('按钮')
    expect(html).toContain('堆叠布局')
  })

  it('inserts dropped parts at explicit sibling index for leaf drops and appends for containers', () => {
    const page: IPage = {
      id: 'orders',
      root: {
        id: 'layout',
        part: 'shadcn:stack',
        children: [
          { id: 'first', part: 'shadcn:button' },
          { id: 'second', part: 'shadcn:button' }
        ]
      }
    }
    const appended = applyInsertNode(page, BUTTON_UNIT, 'layout', undefined, 'zh')
    expect(appended?.page.root.children?.map((c) => c.id)).toEqual([
      'first',
      'second',
      appended?.newId
    ])
    const afterFirst = applyInsertNode(page, BUTTON_UNIT, 'layout', undefined, 'zh', undefined, 1)
    expect(afterFirst?.page.root.children?.map((c) => c.id)).toEqual([
      'first',
      afterFirst?.newId,
      'second'
    ])
  })

  it('applies base Tailwind layout tokens and separate per-breakpoint responsive overrides', () => {
    const tokens = extractThemeSpacingTokens([THEME_UNIT])
    expect(tokens.some((t) => t.px === '24px' && t.twScale === '6')).toBe(true)

    const baseClass = applyBaseLayoutClassName(
      undefined,
      { direction: 'row', gap: '24px', align: 'center' },
      tokens
    )
    expect(baseClass).toContain('flex')
    expect(baseClass).toContain('flex-row')
    expect(baseClass).toContain('gap-6')
    expect(baseClass).toContain('items-center')

    const responsive = applyResponsiveLayoutPatch(undefined, 'mobile', {
      direction: 'column',
      hidden: true
    })
    expect(responsive.mobile?.layout?.direction).toBe('column')
    expect(responsive.mobile?.hidden).toBe(true)

    const node: INode = {
      id: 'stack-1',
      part: 'shadcn:stack',
      className: baseClass,
      responsive
    }
    const desktopView = readNodeLayoutView(node, 'desktop')
    expect(desktopView.direction).toBe('row')
    expect(desktopView.gap).toBe('24px')
    expect(desktopView.align).toBe('center')
    expect(desktopView.hidden).toBe(false)

    const mobileView = readNodeLayoutView(node, 'mobile')
    expect(mobileView.direction).toBe('column')
    expect(mobileView.hidden).toBe(true)
  })

  it('derives supported interaction states and implicit ARIA roles generically from part config', () => {
    expect(resolveSupportedStates(BUTTON_UNIT.config)).toEqual(['hover', 'focus', 'disabled'])
    expect(resolveSupportedStates(STACK_UNIT.config)).toEqual(['hover'])
    expect(
      resolveDerivedAriaRole(BUTTON_UNIT.config, { id: 'reload', part: 'shadcn:button' })
    ).toBe('button')
    expect(resolveDerivedAriaRole(STACK_UNIT.config, { id: 'stack-1', part: 'shadcn:stack' })).toBe(
      'region'
    )
  })

  it('resolves bilingual catalog entries for $t references and literal fallbacks', () => {
    const refField = resolveI18nField([MESSAGES_UNIT], { $t: 'orders.reload' })
    expect(refField.isMessageRef).toBe(true)
    expect(refField.zh).toBe('刷新')
    expect(refField.en).toBe('Reload')

    const literalField = resolveI18nField([MESSAGES_UNIT], 'Save')
    expect(literalField.isMessageRef).toBe(false)
    expect(literalField.zh).toBe('Save')
    expect(literalField.en).toBe('Save')
  })

  it('renders required E4 Phase 1 test ids across topbar, canvas toolbar, and inspector controls', () => {
    const page: IPage = {
      id: 'orders',
      root: {
        id: 'layout',
        part: 'shadcn:stack',
        children: [
          { id: 'filter', part: 'shadcn:button' },
          { id: 'reload', part: 'shadcn:button' }
        ]
      }
    }
    const barHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioEditorBar, {
          locale: 'zh',
          pageId: 'orders',
          pageOptions: [{ value: 'orders', label: '订单' }],
          undoDisabled: true,
          redoDisabled: true
        })
      )
    )
    expect(barHtml).toContain('data-testid="editor-topbar"')
    expect(barHtml).toContain('data-testid="seg-device-width"')

    const canvasHtml = renderToStaticMarkup(
      createElement(
        TooltipProvider,
        null,
        createElement(StudioCanvas, {
          src: '/__preview/',
          page,
          selected: 'reload',
          units: [STACK_UNIT, BUTTON_UNIT],
          locale: 'zh'
        })
      )
    )
    expect(canvasHtml).toContain('data-testid="canvas-selection-toolbar"')
    for (const action of ['move-up', 'move-down', 'duplicate', 'wrap-fragment', 'delete']) {
      expect(canvasHtml).toContain(`data-action="${action}"`)
    }

    const sectionHtml = renderToStaticMarkup(
      createElement(StudioInspectorSection, {
        sectionId: 'layout',
        title: '布局'
      })
    )
    expect(sectionHtml).toContain('data-testid="inspector-section-layout"')
    expect(sectionHtml).toContain('data-testid="section-title"')

    const layoutHtml = renderToStaticMarkup(
      createElement(StudioLayoutEditor, {
        nodeId: 'stack-1',
        isContainer: true,
        deviceWidth: 'mobile',
        spacingTokens: extractThemeSpacingTokens([THEME_UNIT]),
        locale: 'zh'
      })
    )
    expect(layoutHtml).toContain('data-testid="responsive-breakpoint"')
    expect(layoutHtml).toContain('data-testid="responsive-hidden"')
    expect(layoutHtml).toContain('data-testid="layout-direction-row"')
    expect(layoutHtml).toContain('data-testid="layout-direction-column"')
    expect(layoutHtml).toContain('data-testid="layout-gap"')
    expect(layoutHtml).toContain('data-testid="layout-align-center"')

    const stateHtml = renderToStaticMarkup(
      createElement(StudioStateEditor, {
        nodeId: 'reload',
        supportedStates: ['hover', 'focus', 'disabled'],
        locale: 'zh'
      })
    )
    expect(stateHtml).toContain('data-testid="state-tab-hover"')
    expect(stateHtml).toContain('data-testid="state-tab-disabled"')
    expect(stateHtml).toContain('data-testid="state-style-opacity"')
    expect(stateHtml).toContain('data-testid="state-preview"')

    const a11yHtml = renderToStaticMarkup(
      createElement(StudioA11yEditor, {
        nodeId: 'reload',
        ariaLabelZh: '刷新订单',
        ariaLabelEn: 'Reload orders',
        derivedRole: 'button',
        locale: 'zh'
      })
    )
    expect(a11yHtml).toContain('data-testid="aria-label-zh"')
    expect(a11yHtml).toContain('data-testid="aria-label-en"')
  })
})
