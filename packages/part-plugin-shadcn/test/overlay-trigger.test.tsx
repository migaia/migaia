/**
 * The context menu takes its trigger as a named slot: it declares `slots: ['trigger']`, renders a
 * given `trigger` node as the primitive's trigger (the node keeps its own content), and falls back
 * to the built-in `triggerLabel` button only when no trigger is given. Other overlays compose a
 * trigger part instead (see overlay-split.test.tsx).
 */
import './dom-setup.ts'
import { createElement, type ComponentType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import contextMenuPart, { ShadcnContextMenu } from '../src/parts/context-menu/index.tsx'

/** One overlay part: its definition and its component. */
type IOverlayCase = {
  readonly name: string
  readonly definition: { readonly slots?: readonly string[] }
  readonly component: ComponentType<Record<string, unknown>>
}

/** Overlay parts that own a trigger slot. */
const OVERLAYS: readonly IOverlayCase[] = [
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
})
