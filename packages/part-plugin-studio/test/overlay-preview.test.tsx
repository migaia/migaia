/**
 * Overlay preview on the canvas: the selection toolbar shows a pressed-state toggle
 * (`data-action="overlay-preview"`) only for an overlay part, which declares the `trigger` slot and
 * an `open` prop. Pressing it posts the open-state message to the preview frame; pressing again,
 * selecting another node, or the preview reporting the overlay closed (Escape) ends the preview.
 * Nothing is written to the page.
 */
import { act, createElement, createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import { StudioCanvas, type IPage, type IUnit } from '../src/runtime-entry.ts'
import {
  isOverlayPart,
  OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE,
  overlayPreviewMessage
} from '../src/studio-helpers/overlay-preview.ts'

afterEach(unmountWindow)

/** Dialog part: declares the trigger slot and an `open` prop. */
const DIALOG_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:dialog',
  path: 'parts/dialog.tsx',
  config: { props: { open: 'boolean', title: 'string' }, slots: ['trigger'], container: true }
}

/** Button part: no trigger slot. */
const BUTTON_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:button',
  path: 'parts/button.tsx',
  config: { props: { label: 'string' } }
}

/** Page with a dialog and a button. */
const PAGE: IPage = {
  id: 'orders',
  root: {
    id: 'layout',
    part: 'shadcn:stack',
    children: [
      { id: 'confirm', part: 'shadcn:dialog' },
      { id: 'reload', part: 'shadcn:button' }
    ]
  }
}

/** Canvas overlay stub: holds the iframe ref the canvas posts through. */
function overlayStub() {
  return {
    iframeRef: createRef<HTMLIFrameElement>(),
    highlights: {},
    dropHint: undefined,
    guides: [],
    sync: () => undefined,
    onIframeLoad: () => undefined,
    onOverlayMove: () => undefined,
    onOverlayDown: () => undefined,
    onOverlayUp: () => undefined,
    onOverlayLeave: () => undefined,
    onDragOver: () => undefined,
    onDragLeave: () => undefined,
    onDrop: () => undefined
  }
}

/** Canvas props selecting `selected`, with `overlay`. */
function canvasProps(selected: string, overlay?: ReturnType<typeof overlayStub>) {
  return {
    src: '/__preview/',
    page: PAGE,
    selected,
    units: [DIALOG_UNIT, BUTTON_UNIT],
    locale: 'zh' as const,
    overlay
  }
}

/** Canvas element with `props`, inside the tooltip provider the studio shell supplies. */
function canvas(props: Record<string, unknown>) {
  return createElement(TooltipProvider, null, createElement(StudioCanvas, props))
}

/** The overlay-preview toggle in `win`, or null. */
function toggleOf(win: IWindow): HTMLButtonElement | null {
  return win.document.querySelector(
    '[data-testid="canvas-selection-toolbar"] [data-action="overlay-preview"]'
  )
}

describe('overlay part detection and message', () => {
  it('treats a part with the trigger slot and an open prop as an overlay', () => {
    expect(isOverlayPart(DIALOG_UNIT.config)).toBe(true)
    expect(isOverlayPart(BUTTON_UNIT.config)).toBe(false)
    expect(isOverlayPart({ slots: ['trigger'] })).toBe(false)
    expect(isOverlayPart(undefined)).toBe(false)
  })

  it('builds the open-state message for one node', () => {
    expect(overlayPreviewMessage('confirm', true)).toEqual({
      type: 'part-preview:set-open',
      nodeId: 'confirm',
      open: true
    })
  })
})

describe('canvas overlay-preview toggle', () => {
  it('shows an unpressed toggle only when an overlay is selected', () => {
    /** Canvas markup with the dialog selected. */
    const dialogHtml = renderToStaticMarkup(canvas(canvasProps('confirm')))
    expect(dialogHtml).toMatch(
      /data-action="overlay-preview"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-action="overlay-preview"/
    )
    /** Canvas markup with the button selected. */
    const buttonHtml = renderToStaticMarkup(canvas(canvasProps('reload')))
    expect(buttonHtml).not.toContain('data-action="overlay-preview"')
  })

  it('opens and closes the overlay in the preview frame without writing', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    /** Structure actions emitted (must stay empty: the preview writes nothing). */
    const actions: unknown[] = []
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() =>
      mounted.root?.render(
        canvas({
          ...canvasProps('confirm', overlay),
          onStructureAction: (a: unknown) => actions.push(a)
        })
      )
    )
    /** Messages posted into the preview frame. */
    const posted: unknown[] = []
    /** Preview frame window. */
    const frameWin = overlay.iframeRef.current?.contentWindow as Window
    frameWin.postMessage = (message: unknown) => posted.push(message)

    act(() => toggleOf(win)?.click())
    expect(posted).toContainEqual(overlayPreviewMessage('confirm', true))
    expect(toggleOf(win)?.getAttribute('aria-pressed')).toBe('true')

    act(() => toggleOf(win)?.click())
    expect(posted.at(-1)).toEqual(overlayPreviewMessage('confirm', false))
    expect(toggleOf(win)?.getAttribute('aria-pressed')).toBe('false')
    expect(actions).toEqual([])
  })

  it('closes the preview when another node is selected', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() => mounted.root?.render(canvas(canvasProps('confirm', overlay))))
    /** Messages posted into the preview frame. */
    const posted: unknown[] = []
    /** Preview frame window. */
    const frameWin = overlay.iframeRef.current?.contentWindow as Window
    frameWin.postMessage = (message: unknown) => posted.push(message)
    act(() => toggleOf(win)?.click())
    act(() => mounted.root?.render(canvas(canvasProps('reload', overlay))))
    expect(posted).toContainEqual(overlayPreviewMessage('confirm', false))
    // Selecting the dialog again starts unpressed.
    act(() => mounted.root?.render(canvas(canvasProps('confirm', overlay))))
    expect(toggleOf(win)?.getAttribute('aria-pressed')).toBe('false')
  })

  it('unpresses when the preview reports the overlay closed', async () => {
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
    act(() => mounted.root?.render(canvas(canvasProps('confirm', overlay))))
    /** Preview frame window. */
    const frameWin = overlay.iframeRef.current?.contentWindow as Window
    frameWin.postMessage = () => undefined
    act(() => toggleOf(win)?.click())
    act(() => {
      win.dispatchEvent(
        new win.MessageEvent('message', {
          data: { type: OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE, nodeId: 'confirm' },
          source: frameWin as never
        })
      )
    })
    expect(toggleOf(win)?.getAttribute('aria-pressed')).toBe('false')
  })
})
