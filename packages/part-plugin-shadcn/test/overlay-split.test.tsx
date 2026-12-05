/**
 * Overlay parts follow the shadcn composition: a root part holds the open state, and metadata
 * composes its trigger, content, title, description, close and action parts as children. No overlay
 * part switches a built-in trigger, header or footer on a prop. Sheets and drawers are dialog roots
 * with their own content part; dropdown items are parts, not an `items` list.
 */
import './dom-setup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  checkEscapeLeaves,
  isOverlayPart,
  scanProject,
  type IFinding,
  type IProject
} from '@migaia/part-host'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnAlertDialogAction } from '../src/parts/alert-dialog-action/index.tsx'
import { ShadcnAlertDialogCancel } from '../src/parts/alert-dialog-cancel/index.tsx'
import { ShadcnAlertDialogClose } from '../src/parts/alert-dialog-close/index.tsx'
import { ShadcnAlertDialogContent } from '../src/parts/alert-dialog-content/index.tsx'
import { ShadcnAlertDialogDescription } from '../src/parts/alert-dialog-description/index.tsx'
import { ShadcnAlertDialogTitle } from '../src/parts/alert-dialog-title/index.tsx'
import { ShadcnAlertDialogTrigger } from '../src/parts/alert-dialog-trigger/index.tsx'
import alertDialogPart, { ShadcnAlertDialog } from '../src/parts/alert-dialog/index.tsx'
import { ShadcnDialogClose } from '../src/parts/dialog-close/index.tsx'
import { ShadcnDialogContent } from '../src/parts/dialog-content/index.tsx'
import { ShadcnDialogDescription } from '../src/parts/dialog-description/index.tsx'
import { ShadcnDialogFooter } from '../src/parts/dialog-footer/index.tsx'
import { ShadcnDialogHeader } from '../src/parts/dialog-header/index.tsx'
import { ShadcnDialogTitle } from '../src/parts/dialog-title/index.tsx'
import { ShadcnDialogTrigger } from '../src/parts/dialog-trigger/index.tsx'
import dialogPart, { ShadcnDialog } from '../src/parts/dialog/index.tsx'
import { ShadcnDrawerContent } from '../src/parts/drawer-content/index.tsx'
import { ShadcnDropdownMenuContent } from '../src/parts/dropdown-menu-content/index.tsx'
import { ShadcnDropdownMenuItem } from '../src/parts/dropdown-menu-item/index.tsx'
import { ShadcnDropdownMenuSeparator } from '../src/parts/dropdown-menu-separator/index.tsx'
import { ShadcnDropdownMenuShortcut } from '../src/parts/dropdown-menu-shortcut/index.tsx'
import { ShadcnDropdownMenuTrigger } from '../src/parts/dropdown-menu-trigger/index.tsx'
import dropdownMenuPart, { ShadcnDropdownMenu } from '../src/parts/dropdown-menu/index.tsx'
import { ShadcnHoverCardContent } from '../src/parts/hover-card-content/index.tsx'
import { ShadcnHoverCardTrigger } from '../src/parts/hover-card-trigger/index.tsx'
import hoverCardPart, { ShadcnHoverCard } from '../src/parts/hover-card/index.tsx'
import { ShadcnPopoverContent } from '../src/parts/popover-content/index.tsx'
import { ShadcnPopoverTrigger } from '../src/parts/popover-trigger/index.tsx'
import popoverPart, { ShadcnPopover } from '../src/parts/popover/index.tsx'
import { ShadcnSheetContent } from '../src/parts/sheet-content/index.tsx'
import tooltipContentPart, { ShadcnTooltipContent } from '../src/parts/tooltip-content/index.tsx'
import { ShadcnTooltipTrigger } from '../src/parts/tooltip-trigger/index.tsx'
import tooltipPart, { ShadcnTooltip } from '../src/parts/tooltip/index.tsx'

/** Overlay parts after the split; each must exist and be a clean escape leaf. */
const OVERLAY_PARTS = [
  'dialog',
  'dialog-trigger',
  'dialog-content',
  'dialog-header',
  'dialog-footer',
  'dialog-title',
  'dialog-description',
  'dialog-close',
  'sheet-content',
  'drawer-content',
  'alert-dialog',
  'alert-dialog-trigger',
  'alert-dialog-content',
  'alert-dialog-title',
  'alert-dialog-description',
  'alert-dialog-close',
  'alert-dialog-cancel',
  'alert-dialog-action',
  'popover',
  'popover-trigger',
  'popover-content',
  'hover-card',
  'hover-card-trigger',
  'hover-card-content',
  'tooltip',
  'tooltip-trigger',
  'tooltip-content',
  'dropdown-menu',
  'dropdown-menu-trigger',
  'dropdown-menu-content',
  'dropdown-menu-item',
  'dropdown-menu-separator',
  'dropdown-menu-shortcut'
].map((name) => `shadcn:${name}`)

/** Parts the split replaces with content parts under a dialog root. */
const REMOVED_PARTS = ['shadcn:sheet', 'shadcn:drawer']

/** Temporary project that enables only the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots cleaned up after each test. */
const mounts: { readonly container: HTMLDivElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'overlay-split-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'overlay' })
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

/** First element matching `selector` in the test document. */
function find(selector: string): HTMLElement | null {
  return testDomWindow.document.querySelector<HTMLElement>(selector)
}

/** Presses Escape on the test document. */
function pressEscape(): void {
  act(() => {
    testDomWindow.document.dispatchEvent(
      new testDomWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    )
  })
}

/** Clicks `element` inside `act`. */
function click(element: HTMLElement | null): void {
  act(() => {
    element?.click()
  })
}

/** An alert dialog composed the way metadata composes it, open by default. */
function alertDialog(
  dismiss: { readonly escape?: boolean; readonly outside?: boolean } | undefined,
  events: {
    readonly onOpenChange?: (open: boolean) => void
    readonly onCancel?: () => void
    readonly onConfirm?: () => void
  }
): ReactElement {
  return h(
    ShadcnAlertDialog,
    { defaultOpen: true, onOpenChange: events.onOpenChange },
    h(
      ShadcnAlertDialogContent,
      { dismiss },
      h(ShadcnAlertDialogTitle, { text: 'Delete record' }),
      h(ShadcnAlertDialogDescription, { text: 'Permanent action' }),
      h(ShadcnAlertDialogClose, { label: 'Close', onCancel: events.onCancel }),
      h(ShadcnAlertDialogCancel, { onCancel: events.onCancel }, h('button', { id: 'no' }, 'No')),
      h(ShadcnAlertDialogAction, { onConfirm: events.onConfirm }, h('button', { id: 'yes' }, 'Yes'))
    )
  )
}

describe('overlay parts', () => {
  it('exist as clean escape leaves and replace the sheet and drawer roots', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(OVERLAY_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(REMOVED_PARTS.filter((id) => declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => OVERLAY_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('opens a dialog from its trigger part and labels it by its title part', () => {
    mount(
      h(
        ShadcnDialog,
        null,
        h(ShadcnDialogTrigger, null, h('b', { id: 'open' }, 'Open')),
        h(
          ShadcnDialogContent,
          { testId: 'dlg' },
          h(
            ShadcnDialogHeader,
            null,
            h(ShadcnDialogTitle, { text: 'Hello' }),
            h(ShadcnDialogDescription, { text: 'Details' })
          ),
          h(ShadcnDialogFooter, null, h(ShadcnDialogClose, { label: 'Dismiss' }))
        )
      )
    )
    expect(find('[role="dialog"]')).toBeNull()
    click(find('#open'))
    /** Open dialog. */
    const dialog = find('[role="dialog"]')
    expect(dialog?.getAttribute('data-testid')).toBe('dlg')
    expect(find(`#${dialog?.getAttribute('aria-labelledby') ?? 'x'}`)?.textContent).toBe('Hello')
    click(find('[aria-label="Dismiss"]'))
    expect(find('[role="dialog"]')).toBeNull()
  })

  it('applies the dismiss policy of the dialog content', () => {
    /** Open-state changes. */
    const changes: boolean[] = []
    mount(
      h(
        ShadcnDialog,
        { defaultOpen: true, onOpenChange: (open: boolean) => changes.push(open) },
        h(ShadcnDialogContent, { dismiss: { escape: false } }, h(ShadcnDialogTitle, { text: 'T' }))
      )
    )
    expect(find('[data-slot="dialog-content"]')?.getAttribute('data-dismiss-escape')).toBe('false')
    pressEscape()
    expect(changes).toEqual([])
    expect(find('[role="dialog"]')).not.toBeNull()
  })

  it('places sheet and drawer content on their side under a dialog root', () => {
    mount(
      h(
        ShadcnDialog,
        { defaultOpen: true },
        h(ShadcnSheetContent, { side: 'left' }, h(ShadcnDialogTitle, { text: 'Nav' }))
      )
    )
    expect(find('[data-slot="sheet-content"]')?.getAttribute('data-side')).toBe('left')
    mount(
      h(
        ShadcnDialog,
        { defaultOpen: true },
        h(ShadcnDrawerContent, { direction: 'right' }, h(ShadcnDialogTitle, { text: 'Panel' }))
      )
    )
    expect(find('[data-slot="drawer-content"]')?.getAttribute('data-direction')).toBe('right')
  })

  it('keeps an alert dialog open on an outside click by default and closes from its close part', () => {
    /** Open-state changes. */
    const changes: boolean[] = []
    /** Cancel listener. */
    const onCancel = vi.fn()
    mount(alertDialog(undefined, { onOpenChange: (open) => changes.push(open), onCancel }))
    /** Alert dialog content. */
    const content = find('[data-slot="alert-dialog-content"]')
    expect(content?.getAttribute('data-dismiss-escape')).toBe('true')
    expect(content?.getAttribute('data-dismiss-outside')).toBe('false')
    click(find('[data-slot="alert-dialog-overlay"]'))
    expect(changes).toEqual([])
    click(find('[data-slot="alert-dialog-close"]'))
    expect(find('[data-slot="alert-dialog-content"]')).toBeNull()
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(changes).toEqual([false])
  })

  it('closes an alert dialog on Escape unless its content blocks it', () => {
    /** Open-state changes. */
    const changes: boolean[] = []
    mount(alertDialog(undefined, { onOpenChange: (open) => changes.push(open) }))
    pressEscape()
    expect(changes).toEqual([false])
    changes.length = 0
    mount(alertDialog({ escape: false }, { onOpenChange: (open) => changes.push(open) }))
    pressEscape()
    expect(changes).toEqual([])
  })

  it('closes an alert dialog on an outside click when its content allows it', () => {
    /** Open-state changes. */
    const changes: boolean[] = []
    mount(alertDialog({ outside: true }, { onOpenChange: (open) => changes.push(open) }))
    click(find('[data-slot="alert-dialog-overlay"]'))
    expect(changes).toEqual([false])
  })

  it('reports confirm and cancel from the action and cancel parts', () => {
    /** Confirm listener. */
    const onConfirm = vi.fn()
    /** Cancel listener. */
    const onCancel = vi.fn()
    mount(alertDialog(undefined, { onConfirm, onCancel }))
    click(find('#yes'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    mount(alertDialog(undefined, { onConfirm, onCancel }))
    click(find('#no'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('opens an alert dialog from its trigger part', () => {
    mount(
      h(
        ShadcnAlertDialog,
        null,
        h(ShadcnAlertDialogTrigger, null, h('b', { id: 'ask' }, 'Delete')),
        h(ShadcnAlertDialogContent, null, h(ShadcnAlertDialogTitle, { text: 'Sure?' }))
      )
    )
    expect(find('[role="alertdialog"]')).toBeNull()
    click(find('#ask'))
    expect(find('[role="alertdialog"]')).not.toBeNull()
  })

  it('opens a popover from its trigger part', () => {
    mount(
      h(
        ShadcnPopover,
        null,
        h(ShadcnPopoverTrigger, null, h('b', { id: 'pop' }, 'Open')),
        h(ShadcnPopoverContent, { align: 'end' }, h('i', { id: 'inside' }, 'In'))
      )
    )
    expect(find('#inside')).toBeNull()
    click(find('#pop'))
    expect(find('#inside')).not.toBeNull()
  })

  it('renders hover-card and tooltip triggers around the composed node', () => {
    /** Hover-card markup. */
    const hover = renderToStaticMarkup(
      h(
        ShadcnHoverCard,
        null,
        h(ShadcnHoverCardTrigger, null, h('u', null, 'Ada')),
        h(ShadcnHoverCardContent, null, 'Profile')
      )
    )
    /** Tooltip markup. */
    const tip = renderToStaticMarkup(
      h(
        ShadcnTooltip,
        null,
        h(ShadcnTooltipTrigger, null, h('u', null, 'Info')),
        h(ShadcnTooltipContent, { text: 'More' })
      )
    )
    expect(hover).toMatch(/data-slot="trigger"[^>]*><u>Ada<\/u>/)
    expect(tip).toMatch(/data-slot="trigger"[^>]*><u>Info<\/u>/)
  })

  it('lets the editor preview every overlay root open', () => {
    /** Overlay root part configs by part id. */
    const roots = {
      dialog: dialogPart,
      'alert-dialog': alertDialogPart,
      popover: popoverPart,
      'hover-card': hoverCardPart,
      tooltip: tooltipPart,
      'dropdown-menu': dropdownMenuPart
    }
    /** Root ids the overlay rule does not match. */
    const missing = Object.entries(roots)
      .filter(([, config]) => !isOverlayPart(config))
      .map(([id]) => id)
    expect(missing).toEqual([])
  })

  it('opens hover-card and tooltip content from the open prop and reports closing', () => {
    /** Open-state reports. */
    const onOpenChange = vi.fn()
    mount(
      h(
        'div',
        null,
        h(
          ShadcnHoverCard,
          { open: true, onOpenChange },
          h(ShadcnHoverCardTrigger, null, h('u', null, 'Ada')),
          h(ShadcnHoverCardContent, null, h('i', { id: 'hover-body' }, 'Profile'))
        ),
        h(
          ShadcnTooltip,
          { open: true, onOpenChange },
          h(ShadcnTooltipTrigger, null, h('u', null, 'Info')),
          h(ShadcnTooltipContent, { text: 'More' })
        )
      )
    )
    expect(find('#hover-body')).not.toBeNull()
    expect(testDomWindow.document.body.textContent).toContain('More')
    act(() => {
      testDomWindow.document.dispatchEvent(
        new testDomWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      )
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('shows composed tooltip content in place of its text', () => {
    mount(
      h(
        ShadcnTooltip,
        { open: true },
        h(ShadcnTooltipTrigger, null, h('u', null, 'Undo')),
        h(
          ShadcnTooltipContent,
          { text: 'unused' },
          h('b', { id: 'tip-name' }, 'Undo'),
          h('kbd', { id: 'tip-keys' }, '⌘Z')
        )
      )
    )
    expect([find('#tip-name')?.textContent, find('#tip-keys')?.textContent]).toEqual(['Undo', '⌘Z'])
    expect(testDomWindow.document.body.textContent).not.toContain('unused')
    expect((tooltipContentPart as { readonly container?: boolean }).container).toBe(true)
  })

  it('renders a dropdown item without text as its children only', () => {
    mount(
      h(
        ShadcnDropdownMenu,
        { defaultOpen: true },
        h(ShadcnDropdownMenuTrigger, null, h('b', null, 'Menu')),
        h(
          ShadcnDropdownMenuContent,
          null,
          h(ShadcnDropdownMenuItem, null, h('i', { id: 'only-child' }, 'Custom'))
        )
      )
    )
    /** The only menu item. */
    const item = testDomWindow.document.querySelector<HTMLElement>('[role="menuitem"]')
    expect(item?.querySelector('span')).toBeNull()
    expect(item?.firstElementChild?.id).toBe('only-child')
  })

  it('reports the value of a selected dropdown item', () => {
    /** Selection listener. */
    const onSelect = vi.fn()
    mount(
      h(
        ShadcnDropdownMenu,
        { defaultOpen: true },
        h(ShadcnDropdownMenuTrigger, null, h('b', null, 'Menu')),
        h(
          ShadcnDropdownMenuContent,
          null,
          h(
            ShadcnDropdownMenuItem,
            { text: 'CSV', value: 'csv', onSelect },
            h(ShadcnDropdownMenuShortcut, { text: '⌘C' })
          ),
          h(ShadcnDropdownMenuSeparator, null),
          h(ShadcnDropdownMenuItem, { text: 'PDF', value: 'pdf', disabled: true, onSelect })
        )
      )
    )
    /** Menu items. */
    const items = [...testDomWindow.document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(items.map((item) => item.textContent)).toEqual(['CSV⌘C', 'PDF'])
    click(items[0] ?? null)
    expect(onSelect).toHaveBeenCalledWith('csv')
  })
})
