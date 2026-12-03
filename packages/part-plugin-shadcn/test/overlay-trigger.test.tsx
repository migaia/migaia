/**
 * Overlay parts take their trigger as a named slot: each overlay declares `slots: ['trigger']`,
 * renders a given `trigger` node as the primitive's trigger (the node keeps its own content), and
 * falls back to the built-in `triggerLabel` button only when no trigger is given. Clicking a
 * slotted trigger opens the dialog.
 */
import './dom-setup.ts'
import { act, createElement, type ComponentType, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { testDomWindow } from './dom-setup.ts'
import alertDialogPart, { ShadcnAlertDialog } from '../src/parts/alert-dialog/index.tsx'
import contextMenuPart, { ShadcnContextMenu } from '../src/parts/context-menu/index.tsx'
import dialogPart, { ShadcnDialog } from '../src/parts/dialog/index.tsx'
import drawerPart, { ShadcnDrawer } from '../src/parts/drawer/index.tsx'
import dropdownMenuPart, { ShadcnDropdownMenu } from '../src/parts/dropdown-menu/index.tsx'
import hoverCardPart, { ShadcnHoverCard } from '../src/parts/hover-card/index.tsx'
import popoverPart, { ShadcnPopover } from '../src/parts/popover/index.tsx'
import sheetPart, { ShadcnSheet } from '../src/parts/sheet/index.tsx'
import tooltipPart, { ShadcnTooltip } from '../src/parts/tooltip/index.tsx'

/** One overlay part: its definition and its component. */
type IOverlayCase = {
  readonly name: string
  readonly definition: { readonly slots?: readonly string[] }
  readonly component: ComponentType<Record<string, unknown>>
}

/** Every overlay part that owns a trigger slot. */
const OVERLAYS: readonly IOverlayCase[] = [
  { name: 'dialog', definition: dialogPart, component: ShadcnDialog as never },
  { name: 'alert-dialog', definition: alertDialogPart, component: ShadcnAlertDialog as never },
  { name: 'sheet', definition: sheetPart, component: ShadcnSheet as never },
  { name: 'drawer', definition: drawerPart, component: ShadcnDrawer as never },
  { name: 'popover', definition: popoverPart, component: ShadcnPopover as never },
  { name: 'hover-card', definition: hoverCardPart, component: ShadcnHoverCard as never },
  { name: 'tooltip', definition: tooltipPart, component: ShadcnTooltip as never },
  { name: 'dropdown-menu', definition: dropdownMenuPart, component: ShadcnDropdownMenu as never },
  { name: 'context-menu', definition: contextMenuPart, component: ShadcnContextMenu as never }
]

/** A recognisable trigger node standing in for a generated `<Node_x />`. */
function triggerNode(): ReactNode {
  return createElement('b', { id: 'slotted-trigger' }, 'Go')
}

describe('overlay trigger slot', () => {
  it('declares the trigger slot on every overlay part', () => {
    for (const overlay of OVERLAYS)
      expect(overlay.definition.slots, overlay.name).toContain('trigger')
  })

  it('renders the slotted trigger instead of the triggerLabel button', () => {
    for (const overlay of OVERLAYS) {
      const html = renderToStaticMarkup(
        createElement(overlay.component, { trigger: triggerNode(), triggerLabel: 'Fallback' })
      )
      expect(html, overlay.name).toContain('id="slotted-trigger"')
      expect(html, overlay.name).not.toContain('Fallback')
    }
  })

  it('keeps the triggerLabel button when no trigger is given', () => {
    for (const overlay of OVERLAYS) {
      const html = renderToStaticMarkup(
        createElement(overlay.component, { triggerLabel: 'Fallback' })
      )
      expect(html, overlay.name).toContain('Fallback')
    }
  })

  it('opens the dialog from the slotted trigger', () => {
    const container = testDomWindow.document.createElement('div')
    testDomWindow.document.body.appendChild(container)
    const root = createRoot(container)
    act(() => {
      root.render(createElement(ShadcnDialog, { trigger: triggerNode(), title: 'Hello' }))
    })
    expect(testDomWindow.document.querySelector('[role="dialog"]')).toBeNull()
    act(() => {
      testDomWindow.document.getElementById('slotted-trigger')?.click()
    })
    expect(testDomWindow.document.querySelector('[role="dialog"]')).not.toBeNull()
    act(() => {
      root.unmount()
    })
    container.remove()
  })
})
