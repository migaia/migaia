/**
 * List parts follow the shadcn composition: a root part holds the selected value, and metadata
 * composes one item part per entry through a `template`. No list part takes an `items` array and
 * maps it to JSX.
 */
import './dom-setup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement as h, useState, type ReactElement, type ReactNode } from 'react'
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
import { ShadcnCarouselContent } from '../src/parts/carousel-content/index.tsx'
import { ShadcnCarouselDot } from '../src/parts/carousel-dot/index.tsx'
import { ShadcnCarouselItem } from '../src/parts/carousel-item/index.tsx'
import { ShadcnCarouselNext } from '../src/parts/carousel-next/index.tsx'
import { ShadcnCarouselPrevious } from '../src/parts/carousel-previous/index.tsx'
import carouselPart, { ShadcnCarousel } from '../src/parts/carousel/index.tsx'
import { ShadcnCellSelectOption } from '../src/parts/cell-select-option/index.tsx'
import cellSelectPart, { ShadcnCellSelect } from '../src/parts/cell-select/index.tsx'
import { ShadcnTableCaption } from '../src/parts/table-caption/index.tsx'
import { ShadcnTableBody } from '../src/parts/table-body/index.tsx'
import { ShadcnTableCell } from '../src/parts/table-cell/index.tsx'
import { ShadcnTableRow } from '../src/parts/table-row/index.tsx'
import tablePart, { ShadcnTable } from '../src/parts/table/index.tsx'
import { calendarMonth } from '../src/calendar-scope.ts'
import { ShadcnCalendarDay } from '../src/parts/calendar-day/index.tsx'
import { ShadcnCalendarGrid } from '../src/parts/calendar-grid/index.tsx'
import { ShadcnCalendarHeading } from '../src/parts/calendar-heading/index.tsx'
import { ShadcnCalendarNext } from '../src/parts/calendar-next/index.tsx'
import { ShadcnCalendarPrevious } from '../src/parts/calendar-previous/index.tsx'
import { ShadcnCalendarWeekday } from '../src/parts/calendar-weekday/index.tsx'
import calendarPart, { ShadcnCalendar } from '../src/parts/calendar/index.tsx'
import { ShadcnCommandEmpty } from '../src/parts/command-empty/index.tsx'
import { ShadcnCommandInput } from '../src/parts/command-input/index.tsx'
import { ShadcnCommandItem } from '../src/parts/command-item/index.tsx'
import { ShadcnCommandList } from '../src/parts/command-list/index.tsx'
import commandPart, { ShadcnCommand } from '../src/parts/command/index.tsx'
import { paginationState } from '../src/pagination-state.ts'
import { ShadcnPaginationContent } from '../src/parts/pagination-content/index.tsx'
import { ShadcnPaginationEllipsis } from '../src/parts/pagination-ellipsis/index.tsx'
import { ShadcnPaginationLink } from '../src/parts/pagination-link/index.tsx'
import { ShadcnPaginationNext } from '../src/parts/pagination-next/index.tsx'
import { ShadcnPaginationPrevious } from '../src/parts/pagination-previous/index.tsx'
import paginationPart, { ShadcnPagination } from '../src/parts/pagination/index.tsx'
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
  'shadcn:breadcrumb-link',
  'shadcn:breadcrumb-page',
  'shadcn:breadcrumb-separator',
  'shadcn:navigation-menu',
  'shadcn:navigation-menu-item',
  'shadcn:select',
  'shadcn:select-trigger',
  'shadcn:select-content',
  'shadcn:select-item',
  'shadcn:pagination',
  'shadcn:pagination-previous',
  'shadcn:pagination-content',
  'shadcn:pagination-link',
  'shadcn:pagination-ellipsis',
  'shadcn:pagination-next',
  'shadcn:command',
  'shadcn:command-input',
  'shadcn:command-list',
  'shadcn:command-item',
  'shadcn:command-empty',
  'shadcn:cell-select',
  'shadcn:cell-select-option',
  'shadcn:carousel',
  'shadcn:carousel-content',
  'shadcn:carousel-item',
  'shadcn:carousel-previous',
  'shadcn:carousel-next',
  'shadcn:carousel-dot',
  'shadcn:table',
  'shadcn:table-caption',
  'shadcn:calendar',
  'shadcn:calendar-previous',
  'shadcn:calendar-next',
  'shadcn:calendar-heading',
  'shadcn:calendar-grid',
  'shadcn:calendar-weekday',
  'shadcn:calendar-day'
]

/** List roots whose entries are now item parts; none may declare an item array prop. */
const LIST_ROOTS = {
  tabs: tabsPart,
  'radio-group': radioGroupPart,
  'toggle-group': toggleGroupPart,
  accordion: accordionPart,
  breadcrumb: breadcrumbPart,
  'navigation-menu': navigationMenuPart,
  select: selectPart,
  pagination: paginationPart,
  command: commandPart,
  'cell-select': cellSelectPart,
  carousel: carouselPart,
  table: tablePart,
  calendar: calendarPart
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

/**
 * Command whose query lives in test state, the way metadata binds `query` to a store and writes
 * `searchChange` back to it. Every reported query also reaches `onSearchChange`.
 */
function StoreBoundCommand(props: {
  readonly selectedValues: readonly string[]
  readonly onSearchChange: (query: string) => void
  readonly children?: ReactNode
}): ReactElement {
  /** Query held by the stand-in store. */
  const [query, setQuery] = useState('')
  return h(
    ShadcnCommand,
    {
      query,
      selectedValues: props.selectedValues,
      onSearchChange: (next: string) => {
        setQuery(next)
        props.onSearchChange(next)
      }
    },
    props.children
  )
}

/** Types `text` into `input` the way React's change tracking sees a user edit. */
function typeInto(input: HTMLInputElement | undefined, text: string): void {
  /** Native value setter bypassing React's tracked value. */
  const setter = Object.getOwnPropertyDescriptor(testDomWindow.HTMLInputElement.prototype, 'value')
  act(() => {
    if (input === undefined) return
    if (setter?.set !== undefined) Reflect.apply(setter.set, input, [text])
    input.dispatchEvent(new testDomWindow.Event('input', { bubbles: true }))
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
        .filter((name) =>
          [
            'items',
            'tabs',
            'options',
            'valueKey',
            'labelKey',
            'total',
            'totalPages',
            'pageSize',
            'columns',
            'rows',
            'cells'
          ].includes(name)
        )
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

  it('shows the placeholder while the value is empty', () => {
    mount(
      h(
        ShadcnSelect,
        { value: '' },
        h(ShadcnSelectTrigger, { placeholder: 'Pick one', testId: 'empty-value' }),
        h(ShadcnSelectContent, null, h(ShadcnSelectItem, { value: 'a', text: 'Alpha' }))
      )
    )
    expect(all('[data-testid="empty-value"]')[0]?.textContent).toContain('Pick one')
  })

  it('renders composed pagination items around the current page and reports a picked page', () => {
    /** Page listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnPagination,
        { page: 2, ariaLabel: 'Pages', onChange },
        h(ShadcnPaginationPrevious, { page: 1, text: 'Back', ariaLabel: 'Previous page' }),
        h(
          ShadcnPaginationContent,
          null,
          h(ShadcnPaginationLink, { page: 1 }),
          h(ShadcnPaginationLink, { page: 2 }),
          h(ShadcnPaginationLink, { page: 3 }),
          h(ShadcnPaginationEllipsis, { label: 'More pages' })
        ),
        h(ShadcnPaginationNext, { page: 3, text: 'Forward', ariaLabel: 'Next page' })
      )
    )
    /** Pagination landmark. */
    const nav = all('nav')[0]
    expect(nav?.getAttribute('aria-label')).toBe('Pages')
    expect(all('nav > ul > li')).toHaveLength(4)
    /** Numbered page buttons. */
    const links = all('[data-slot="pagination-link"] button')
    expect(links.map((link) => link.textContent)).toEqual(['1', '2', '3'])
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null])
    expect(all('[data-slot="pagination-ellipsis"]')[0]?.textContent).toBe('More pages')
    expect(all('button[data-slot="pagination-previous"]')[0]?.textContent).toBe('Back')
    expect(all('button[data-slot="pagination-next"]')[0]?.getAttribute('aria-label')).toBe(
      'Next page'
    )
    act(() => {
      links[2]?.click()
    })
    act(() => {
      links[1]?.click()
    })
    act(() => {
      all('button[data-slot="pagination-previous"]')[0]?.click()
    })
    expect(onChange.mock.calls).toEqual([[3], [1]])
  })

  it('disables the step past either end and every item while the pagination is disabled', () => {
    /** Page listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnPagination,
        { page: 1, onChange },
        h(ShadcnPaginationPrevious, { page: 0, disabled: true, text: 'Back' }),
        h(ShadcnPaginationContent, null, h(ShadcnPaginationLink, { page: 1 })),
        h(ShadcnPaginationNext, { page: 2, text: 'Forward' })
      )
    )
    mount(
      h(
        ShadcnPagination,
        { page: 1, disabled: true, onChange, testId: 'off' },
        h(ShadcnPaginationContent, null, h(ShadcnPaginationLink, { page: 2 })),
        h(ShadcnPaginationNext, { page: 2, text: 'Forward' })
      )
    )
    expect(all('button[data-slot="pagination-previous"]')[0]?.hasAttribute('disabled')).toBe(true)
    expect(
      all('[data-testid="off"] button').map((button) => button.hasAttribute('disabled'))
    ).toEqual([true, true])
    act(() => {
      all('[data-testid="off"] button')[0]?.click()
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('computes a bounded page window with steps from a total and page size', () => {
    expect(paginationState({ page: 5, pageSize: 10, total: 95 })).toEqual({
      page: 5,
      pageCount: 10,
      items: [
        { key: 'page-1', kind: 'page', page: 1 },
        { key: 'gap-start', kind: 'gap', page: 0 },
        { key: 'page-4', kind: 'page', page: 4 },
        { key: 'page-5', kind: 'page', page: 5 },
        { key: 'page-6', kind: 'page', page: 6 },
        { key: 'gap-end', kind: 'gap', page: 0 },
        { key: 'page-10', kind: 'page', page: 10 }
      ],
      previous: 4,
      next: 6,
      atFirst: false,
      atLast: false
    })
    /** Window for an out-of-range page over an empty list. */
    const empty = paginationState({ page: 9, pageSize: 0, total: 0 })
    expect(empty.page).toBe(1)
    expect(empty.pageCount).toBe(1)
    expect(empty.items).toEqual([{ key: 'page-1', kind: 'page', page: 1 }])
    expect([empty.atFirst, empty.atLast]).toEqual([true, true])
    /** Window for a short list keeps every page. */
    const short = paginationState({ page: 3, pageSize: 10, total: 30 })
    expect(short.items.map((item) => item.page)).toEqual([1, 2, 3])
    expect([short.previous, short.next, short.atLast]).toEqual([2, 3, true])
  })

  it('filters composed command items by the typed query and reports it', () => {
    /** Query listener. */
    const onSearchChange = vi.fn()
    mount(
      h(
        StoreBoundCommand,
        { selectedValues: ['save'], onSearchChange },
        h(ShadcnCommandInput, { placeholder: 'Find' }),
        h(
          ShadcnCommandList,
          null,
          h(ShadcnCommandItem, { value: 'open', text: 'Open', shortcut: 'O' }),
          h(ShadcnCommandItem, { value: 'save', text: 'Save' }),
          h(ShadcnCommandItem, { value: 'export', text: 'Export' }),
          h(ShadcnCommandEmpty, { text: 'Nothing' })
        )
      )
    )
    /** Search box. */
    const input = all('input')[0] as HTMLInputElement | undefined
    expect(input?.placeholder).toBe('Find')
    expect(all('[role="option"]').map((item) => item.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false'
    ])
    expect(all('[role="option"]')[0]?.textContent).toBe('OpenO')
    typeInto(input, 'SA')
    expect(onSearchChange).toHaveBeenLastCalledWith('SA')
    expect(all('[role="option"]').map((item) => item.textContent)).toEqual(['Save'])
    typeInto(input, 'zzz')
    /** Listbox children once nothing matches. */
    const rest = [...(all('[role="listbox"]')[0]?.children ?? [])]
    expect(rest.map((child) => child.getAttribute('data-slot'))).toEqual(['command-empty'])
    expect(rest[0]?.textContent).toBe('Nothing')
  })

  it('reports a picked command item and ignores a disabled one', () => {
    /** Pick listener. */
    const onSelect = vi.fn()
    mount(
      h(
        ShadcnCommand,
        { query: 'e', onSelect },
        h(
          ShadcnCommandList,
          null,
          h(ShadcnCommandItem, { value: 'open', text: 'Open' }),
          h(ShadcnCommandItem, { value: 'save', text: 'Save', disabled: true }),
          h(ShadcnCommandItem, { value: 'copy', text: 'Copy' })
        )
      )
    )
    /** Items matching the controlled query. */
    const items = all('[role="option"]')
    expect(items.map((item) => item.textContent)).toEqual(['Open', 'Save'])
    act(() => {
      items[0]?.click()
    })
    act(() => {
      items[1]?.click()
    })
    expect(onSelect.mock.calls).toEqual([['open']])
  })

  it('renders composed cell select options and reports the row, column and picked value', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnCellSelect,
        { rowKey: 'sku-1', column: 'warehouse', value: 'b', onChange },
        h(ShadcnCellSelectOption, { value: 'a', text: 'Alpha' }),
        h(ShadcnCellSelectOption, { value: 'b', text: 'Beta' }),
        h(ShadcnCellSelectOption, { value: 'c', text: 'Gamma', disabled: true })
      )
    )
    /** Native select. */
    const select = all('select')[0] as HTMLSelectElement | undefined
    expect(select?.value).toBe('b')
    expect([...(select?.options ?? [])].map((option) => option.textContent)).toEqual([
      'Alpha',
      'Beta',
      'Gamma'
    ])
    expect(select?.options[2]?.disabled).toBe(true)
    act(() => {
      if (select === undefined) return
      select.value = 'a'
      select.dispatchEvent(new testDomWindow.Event('change', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledWith({ rowKey: 'sku-1', column: 'warehouse', value: 'a' })
  })

  it('shows the composed carousel slide of the active index and steps through the count', () => {
    /** Slide listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnCarousel,
        { activeIndex: 2, count: 3, onChange, testId: 'end' },
        h(
          ShadcnCarouselContent,
          null,
          h(ShadcnCarouselItem, { index: 0 }, h('i', null, 'A')),
          h(ShadcnCarouselItem, { index: 1 }, h('i', null, 'B')),
          h(ShadcnCarouselItem, { index: 2 }, h('i', null, 'C'))
        ),
        h(ShadcnCarouselPrevious, { ariaLabel: 'Previous slide' }),
        h(ShadcnCarouselDot, { index: 0, ariaLabel: 'Slide 1' }),
        h(ShadcnCarouselDot, { index: 2, ariaLabel: 'Slide 3' }),
        h(ShadcnCarouselNext, { ariaLabel: 'Next slide' })
      )
    )
    mount(
      h(
        ShadcnCarousel,
        { activeIndex: 2, count: 3, loop: true, onChange, testId: 'loop' },
        h(ShadcnCarouselNext, { ariaLabel: 'Next slide' })
      )
    )
    /** Slides of the first carousel. */
    const slides = all('[data-testid="end"] [aria-roledescription="slide"]')
    expect(slides.map((slide) => slide.hidden)).toEqual([true, true, false])
    expect(
      all('[data-testid="end"] [data-slot="carousel-dot"]').map((dot) =>
        dot.getAttribute('aria-current')
      )
    ).toEqual(['false', 'true'])
    expect(
      all('[data-testid="end"] [data-slot="carousel-next"]')[0]?.hasAttribute('disabled')
    ).toBe(true)
    act(() => {
      all('[data-testid="end"] [data-slot="carousel-previous"]')[0]?.click()
    })
    act(() => {
      all('[data-testid="end"] [data-slot="carousel-dot"]')[0]?.click()
    })
    act(() => {
      all('[data-testid="loop"] [data-slot="carousel-next"]')[0]?.click()
    })
    act(() => {
      all('[data-testid="end"] [data-slot="carousel-dot"]')[1]?.click()
    })
    expect(onChange.mock.calls).toEqual([[1], [0], [0]])
  })

  it('renders a composed table with its caption first and no structured rows', () => {
    mount(
      h(
        ShadcnTable,
        { testId: 'tbl' },
        h(ShadcnTableCaption, { text: 'Recent orders' }),
        h(ShadcnTableBody, null, h(ShadcnTableRow, null, h(ShadcnTableCell, { text: 'ORD-1' })))
      )
    )
    /** Native table. */
    const table = all('[data-testid="tbl"] table')[0]
    expect([...(table?.children ?? [])].map((child) => child.tagName)).toEqual(['CAPTION', 'TBODY'])
    expect(table?.querySelector('caption')?.textContent).toBe('Recent orders')
    expect(Object.keys(tablePart.props).sort()).toEqual(['className', 'testId'])
  })

  it('renders composed calendar days, blocks days outside the range and reports picks', () => {
    /** Day listener. */
    const onChange = vi.fn()
    /** Month listener. */
    const onMonthChange = vi.fn()
    mount(
      h(
        ShadcnCalendar,
        { value: '2026-03-10', month: '2026-03', minDate: '2026-03-05', onChange, onMonthChange },
        h(ShadcnCalendarPrevious, { ariaLabel: 'Previous month' }),
        h(ShadcnCalendarHeading, null),
        h(ShadcnCalendarNext, { ariaLabel: 'Next month' }),
        h(
          ShadcnCalendarGrid,
          null,
          h(ShadcnCalendarWeekday, { text: 'S' }),
          h(ShadcnCalendarDay, { iso: '2026-03-04', day: 4, inMonth: true }),
          h(ShadcnCalendarDay, { iso: '2026-03-10', day: 10, inMonth: true }),
          h(ShadcnCalendarDay, { iso: '2026-04-01', day: 1, inMonth: false })
        )
      )
    )
    expect(all('[data-slot="calendar-heading"]')[0]?.textContent).toBe('2026-03')
    expect(all('[data-slot="calendar-weekday"]')[0]?.textContent).toBe('S')
    /** Day buttons. */
    const days = all('[data-slot="calendar-day"]')
    expect(days.map((day) => day.textContent)).toEqual(['4', '10', '1'])
    expect(days.map((day) => day.hasAttribute('disabled'))).toEqual([true, false, false])
    expect(days.map((day) => day.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(days[2]?.getAttribute('data-outside')).toBe('true')
    act(() => {
      days[1]?.click()
    })
    act(() => {
      days[2]?.click()
    })
    act(() => {
      all('[data-slot="calendar-previous"]')[0]?.click()
    })
    act(() => {
      all('[data-slot="calendar-next"]')[0]?.click()
    })
    expect(onChange.mock.calls).toEqual([['2026-04-01']])
    expect(onMonthChange.mock.calls).toEqual([['2026-02'], ['2026-04']])
  })

  it('shows and steps from the selected day month when no month is bound', () => {
    /** Month listener. */
    const onMonthChange = vi.fn()
    mount(
      h(
        ShadcnCalendar,
        { value: '2026-03-10', onMonthChange },
        h(ShadcnCalendarHeading, null),
        h(ShadcnCalendarNext, { ariaLabel: 'Next month' })
      )
    )
    expect(all('[data-slot="calendar-heading"]')[0]?.textContent).toBe('2026-03')
    act(() => {
      all('[data-slot="calendar-next"]')[0]?.click()
    })
    expect(onMonthChange.mock.calls).toEqual([['2026-04']])
  })

  it('computes a six-week month grid with neighbouring months', () => {
    /** Grid of March 2026. */
    const march = calendarMonth({ month: '2026-03' })
    expect(march.month).toBe('2026-03')
    expect(march.days).toHaveLength(42)
    expect(march.days.filter((day) => day.inMonth)).toHaveLength(31)
    expect(march.days.find((day) => day.iso === '2026-03-10')).toEqual({
      key: '2026-03-10',
      iso: '2026-03-10',
      day: 10,
      inMonth: true
    })
    expect([march.previous, march.next]).toEqual(['2026-02', '2026-04'])
    expect(calendarMonth({ month: '2026-01' }).previous).toBe('2025-12')
  })
})
