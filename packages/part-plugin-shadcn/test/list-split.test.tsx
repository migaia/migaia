/**
 * List parts follow the shadcn composition: a root part holds the selected value, and metadata
 * composes one item part per entry through a `template`. No list part takes an `items` array and
 * maps it to JSX.
 */
import './dom-setup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnAccordionContent } from '../src/parts/accordion-content/index.tsx'
import { ShadcnAccordionItem } from '../src/parts/accordion-item/index.tsx'
import { ShadcnAccordionTrigger } from '../src/parts/accordion-trigger/index.tsx'
import accordionPart, { ShadcnAccordion } from '../src/parts/accordion/index.tsx'
import { ShadcnBreadcrumbItem } from '../src/parts/breadcrumb-item/index.tsx'
import { ShadcnBreadcrumbPage } from '../src/parts/breadcrumb-page/index.tsx'
import { ShadcnBreadcrumbSeparator } from '../src/parts/breadcrumb-separator/index.tsx'
import breadcrumbPart, { ShadcnBreadcrumb } from '../src/parts/breadcrumb/index.tsx'
import { ShadcnNavigationMenuItem } from '../src/parts/navigation-menu-item/index.tsx'
import navigationMenuPart, { ShadcnNavigationMenu } from '../src/parts/navigation-menu/index.tsx'
import { ShadcnSelectContent } from '../src/parts/select-content/index.tsx'
import { ShadcnSelectItem } from '../src/parts/select-item/index.tsx'
import { ShadcnSelectTrigger } from '../src/parts/select-trigger/index.tsx'
import selectPart, { ShadcnSelect } from '../src/parts/select/index.tsx'
import { ShadcnRadioGroupItem } from '../src/parts/radio-group-item/index.tsx'
import radioGroupPart, { ShadcnRadioGroup } from '../src/parts/radio-group/index.tsx'
import { ShadcnToggleGroupItem } from '../src/parts/toggle-group-item/index.tsx'
import toggleGroupPart, { ShadcnToggleGroup } from '../src/parts/toggle-group/index.tsx'
import { ShadcnTabsContent } from '../src/parts/tabs-content/index.tsx'
import { ShadcnTabsList } from '../src/parts/tabs-list/index.tsx'
import { ShadcnTabsTrigger } from '../src/parts/tabs-trigger/index.tsx'
import tabsPart, { ShadcnTabs } from '../src/parts/tabs/index.tsx'

/** List parts after the split; each must exist and be a clean escape leaf. */
const LIST_PARTS = [
  'shadcn:tabs',
  'shadcn:tabs-list',
  'shadcn:tabs-trigger',
  'shadcn:tabs-content',
  'shadcn:radio-group',
  'shadcn:radio-group-item',
  'shadcn:toggle-group',
  'shadcn:toggle-group-item',
  'shadcn:accordion',
  'shadcn:accordion-item',
  'shadcn:accordion-trigger',
  'shadcn:accordion-content',
  'shadcn:breadcrumb',
  'shadcn:breadcrumb-item',
  'shadcn:breadcrumb-page',
  'shadcn:breadcrumb-separator',
  'shadcn:navigation-menu',
  'shadcn:navigation-menu-item',
  'shadcn:select',
  'shadcn:select-trigger',
  'shadcn:select-content',
  'shadcn:select-item'
]

/** List roots whose entries are now item parts; none may declare an item array prop. */
const LIST_ROOTS = {
  tabs: tabsPart,
  'radio-group': radioGroupPart,
  'toggle-group': toggleGroupPart
}

/** Temporary project that enables the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'list-split-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'lists' })
  )
  writeFileSync(
    join(projectRoot, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(projectRoot)
})

afterAll(() => {
  if (projectRoot !== '') rmSync(projectRoot, { recursive: true, force: true })
})

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    act(() => {
      mount.root.unmount()
    })
    mount.container.remove()
  }
})

/** Mounts `element` in the test document. */
function mount(element: ReactElement): void {
  /** Mount container. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  mounts.push({ container, root })
}

/** Elements matching `selector` in the test document. */
function all(selector: string): HTMLElement[] {
  return [...testDomWindow.document.querySelectorAll<HTMLElement>(selector)]
}

/** Presses the pointer on `element` the way Radix tab triggers listen for it. */
function press(element: HTMLElement | undefined): void {
  act(() => {
    element?.dispatchEvent(
      new testDomWindow.PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: false })
    )
    element?.dispatchEvent(new testDomWindow.MouseEvent('mousedown', { bubbles: true, button: 0 }))
  })
}

describe('list parts', () => {
  it('exist as clean escape leaves and take no item arrays', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(LIST_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => LIST_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
    /** Item array props a list root still declares, as `<root>.<prop>`. */
    const arrays = Object.entries(LIST_ROOTS).flatMap(([id, config]) =>
      Object.keys(config.props)
        .filter((name) => ['items', 'tabs', 'options', 'valueKey', 'labelKey'].includes(name))
        .map((name) => `${id}.${name}`)
    )
    expect(arrays).toEqual([])
  })

  it('renders composed tab triggers and the panel of the selected value', () => {
    mount(
      h(
        ShadcnTabs,
        { value: 'b' },
        h(
          ShadcnTabsList,
          null,
          h(ShadcnTabsTrigger, { value: 'a', text: 'Alpha' }),
          h(ShadcnTabsTrigger, { value: 'b', text: 'Beta' })
        ),
        h(ShadcnTabsContent, { value: 'a' }, h('i', { id: 'panel-a' }, 'A')),
        h(ShadcnTabsContent, { value: 'b' }, h('i', { id: 'panel-b' }, 'B'))
      )
    )
    /** Tab triggers. */
    const tabs = all('[role="tab"]')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Alpha', 'Beta'])
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true')
    expect(all('#panel-b')).toHaveLength(1)
    expect(all('#panel-a')).toHaveLength(0)
  })

  it('reports the value of a pressed tab', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnTabs,
        { value: 'a', onChange },
        h(
          ShadcnTabsList,
          null,
          h(ShadcnTabsTrigger, { value: 'a', text: 'Alpha' }),
          h(ShadcnTabsTrigger, { value: 'b', text: 'Beta' })
        )
      )
    )
    press(all('[role="tab"]')[1])
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('renders composed radio items and reports the picked value', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnRadioGroup,
        { value: 'a', orientation: 'horizontal', onChange },
        h(ShadcnRadioGroupItem, { value: 'a', text: 'Alpha' }),
        h(ShadcnRadioGroupItem, { value: 'b', text: 'Beta', disabled: true }),
        h(ShadcnRadioGroupItem, { value: 'c', text: 'Gamma' })
      )
    )
    /** Radio buttons. */
    const radios = all('[role="radio"]')
    expect(radios.map((radio) => radio.closest('label')?.textContent)).toEqual([
      'Alpha',
      'Beta',
      'Gamma'
    ])
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true')
    expect(radios[1]?.hasAttribute('disabled')).toBe(true)
    act(() => {
      radios[2]?.click()
    })
    expect(onChange).toHaveBeenCalledWith('c')
  })

  it('renders composed toggle items in single and multiple mode', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnToggleGroup,
        { type: 'multiple', value: ['a'], variant: 'outline', onChange },
        h(ShadcnToggleGroupItem, { value: 'a', text: 'Bold' }),
        h(ShadcnToggleGroupItem, { value: 'b', text: 'Italic' })
      )
    )
    mount(
      h(
        ShadcnToggleGroup,
        { type: 'single', value: 'x', onChange },
        h(ShadcnToggleGroupItem, { value: 'x', text: 'Left' }),
        h(ShadcnToggleGroupItem, { value: 'y', text: 'Right' })
      )
    )
    /** Toggle buttons, multiple group first. */
    const toggles = all('[data-slot="toggle-group-item"]')
    expect(toggles.map((toggle) => toggle.textContent)).toEqual(['Bold', 'Italic', 'Left', 'Right'])
    act(() => {
      toggles[1]?.click()
    })
    expect(onChange).toHaveBeenLastCalledWith(['a', 'b'])
    act(() => {
      toggles[3]?.click()
    })
    expect(onChange).toHaveBeenLastCalledWith('y')
  })

  it('opens the composed accordion item of the selected value', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnAccordion,
        { defaultValue: 'a', collapsible: true, onChange },
        h(
          ShadcnAccordionItem,
          { value: 'a' },
          h(ShadcnAccordionTrigger, { text: 'First' }),
          h(ShadcnAccordionContent, null, h('i', { id: 'body-a' }, 'A'))
        ),
        h(
          ShadcnAccordionItem,
          { value: 'b' },
          h(ShadcnAccordionTrigger, { text: 'Second' }),
          h(ShadcnAccordionContent, null, h('i', { id: 'body-b' }, 'B'))
        )
      )
    )
    /** Section triggers. */
    const triggers = all('[data-slot="accordion-trigger"]')
    expect(triggers.map((trigger) => trigger.textContent)).toEqual(['First', 'Second'])
    expect(all('#body-a')).toHaveLength(1)
    expect(all('#body-b')).toHaveLength(0)
    act(() => {
      triggers[1]?.click()
    })
    expect(onChange).toHaveBeenLastCalledWith('b')
    expect(all('#body-b')).toHaveLength(1)
  })

  it('renders a composed breadcrumb trail and reports a followed crumb', () => {
    /** Navigation listener. */
    const onNavigate = vi.fn()
    mount(
      h(
        ShadcnBreadcrumb,
        { ariaLabel: 'Trail' },
        h(ShadcnBreadcrumbSeparator, null),
        h(ShadcnBreadcrumbItem, { value: 'home', text: 'Home', onNavigate }),
        h(ShadcnBreadcrumbSeparator, { text: '/' }),
        h(ShadcnBreadcrumbPage, { text: 'Orders', className: 'pg' })
      )
    )
    /** Trail landmark. */
    const nav = all('nav')[0]
    expect(nav?.getAttribute('aria-label')).toBe('Trail')
    expect(nav?.textContent).toBe('Home/Orders')
    expect(all('li[data-slot="breadcrumb-page"].pg')).toHaveLength(1)
    expect(all('[aria-current="page"]').map((page) => page.textContent)).toEqual(['Orders'])
    act(() => {
      all('[data-slot="breadcrumb-item"] button')[0]?.click()
    })
    expect(onNavigate).toHaveBeenCalledWith('home')
  })

  it('renders composed navigation links and reports a followed one', () => {
    /** Navigation listener. */
    const onNavigate = vi.fn()
    mount(
      h(
        ShadcnNavigationMenu,
        { orientation: 'vertical' },
        h(ShadcnNavigationMenuItem, { value: 'home', text: 'Home', active: true, onNavigate }),
        h(ShadcnNavigationMenuItem, { value: 'orders', text: 'Orders', onNavigate }),
        h(ShadcnNavigationMenuItem, { value: 'admin', text: 'Admin', disabled: true, onNavigate })
      )
    )
    /** Navigation links. */
    const links = all('[data-slot="navigation-menu-item"] a')
    expect(links.map((link) => link.textContent)).toEqual(['Home', 'Orders', 'Admin'])
    expect(links[0]?.getAttribute('aria-current')).toBe('page')
    expect(links[2]?.getAttribute('aria-disabled')).toBe('true')
    act(() => {
      links[1]?.click()
    })
    act(() => {
      links[2]?.click()
    })
    expect(onNavigate.mock.calls).toEqual([['orders']])
  })

  it('shows the composed select item of the value on a trigger carrying the field attributes', () => {
    mount(
      h(
        ShadcnSelect,
        { value: 'b', attrs: { id: 'ctl-kind', 'aria-invalid': 'true', 'data-field': 'kind' } },
        h(ShadcnSelectTrigger, { placeholder: 'Pick', size: 'sm', testId: 'kind-select' }),
        h(
          ShadcnSelectContent,
          null,
          h(ShadcnSelectItem, { value: 'a', text: 'Alpha' }),
          h(ShadcnSelectItem, { value: 'b', text: 'Beta' })
        )
      )
    )
    /** Select trigger. */
    const trigger = all('[data-testid="kind-select"]')[0]
    expect(trigger?.getAttribute('role')).toBe('combobox')
    expect(trigger?.textContent).toContain('Beta')
    expect(trigger?.id).toBe('ctl-kind')
    expect(trigger?.getAttribute('aria-invalid')).toBe('true')
    expect(trigger?.getAttribute('data-field')).toBe('kind')
  })

  it('shows the placeholder for an unmatched value and round-trips an empty item value', () => {
    mount(
      h(
        ShadcnSelect,
        { value: 'zzz' },
        h(ShadcnSelectTrigger, { placeholder: 'Pick one', testId: 'unmatched' }),
        h(ShadcnSelectContent, null, h(ShadcnSelectItem, { value: 'a', text: 'Alpha' }))
      )
    )
    mount(
      h(
        ShadcnSelect,
        { value: '' },
        h(ShadcnSelectTrigger, { testId: 'empty-value' }),
        h(
          ShadcnSelectContent,
          null,
          h(ShadcnSelectItem, { value: '', text: 'None' }),
          h(ShadcnSelectItem, { value: 'a', text: 'Alpha' })
        )
      )
    )
    expect(all('[data-testid="unmatched"]')[0]?.textContent).toContain('Pick one')
    expect(all('[data-testid="empty-value"]')[0]?.textContent).toContain('None')
  })
})
