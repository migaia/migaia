/**
 * Overlay preview on the canvas frame: the frame posts the open-state message for the overlay id it
 * is given and the closing message when that id is cleared. Selecting another node, or the preview
 * reporting the overlay closed (Escape), asks for the preview to end through `overlayClosed`.
 * Nothing is written to the page.
 */
import { act, createElement, createRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { mounted, mountWindow, unmountWindow, type IWindow } from './jsdom-window.ts'
import { StudioCanvas, type IPage, type IUnit } from '../src/runtime-entry.ts'
import {
  OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE,
  overlayPreviewMessage
} from '../src/studio-helpers/overlay-preview.ts'

afterEach(unmountWindow)

/** Dialog root part: declares an `open` prop and an `openChange` event. */
const DIALOG_UNIT: IUnit = {
  kind: 'part',
  id: 'shadcn:dialog',
  path: 'parts/dialog.tsx',
  config: { props: { open: 'boolean' }, events: ['openChange'], container: true }
}

/** Button part: no open prop. */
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

/** Canvas props selecting `selected` with overlay `open` previewed, with `overlay`. */
function canvasProps(
  selected: string,
  open: string,
  overlay: ReturnType<typeof overlayStub>,
  closed: string[] = []
) {
  return {
    src: '/__preview/',
    page: PAGE,
    selected,
    overlayPreview: open,
    units: [DIALOG_UNIT, BUTTON_UNIT],
    locale: 'zh' as const,
    overlay,
    onOverlayClosed: () => closed.push(selected)
  }
}

/** Canvas element with `props`, inside the tooltip provider the studio shell supplies. */
function canvas(props: Record<string, unknown>) {
  return createElement(TooltipProvider, null, createElement(StudioCanvas, props))
}

/** Mounts the canvas in `win` and returns the messages it posts into the preview frame. */
async function mountCanvas(
  win: IWindow,
  props: Record<string, unknown>,
  overlay: ReturnType<typeof overlayStub>
) {
  const { createRoot } = await import('react-dom/client')
  mounted.root = createRoot(win.document.getElementById('root') as HTMLElement)
  act(() => mounted.root?.render(canvas({ ...props, overlayPreview: '' })))
  /** Messages posted into the preview frame. */
  const posted: unknown[] = []
  /** Preview frame window. */
  const frameWin = overlay.iframeRef.current?.contentWindow as Window
  frameWin.postMessage = (message: unknown) => posted.push(message)
  act(() => mounted.root?.render(canvas(props)))
  return { posted, frameWin }
}

describe('overlay part detection and message', () => {
  it('builds the open-state message for one node', () => {
    expect(overlayPreviewMessage('confirm', true)).toEqual({
      type: 'part-preview:set-open',
      nodeId: 'confirm',
      open: true
    })
  })
})

describe('canvas overlay preview', () => {
  it('opens the overlay it is given and closes it when cleared, without writing', async () => {
    const win = mountWindow()
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    /** Structure actions emitted (must stay empty: the preview writes nothing). */
    const actions: unknown[] = []
    /** Props previewing the dialog open. */
    const props = {
      ...canvasProps('confirm', 'confirm', overlay),
      onStructureAction: (a: unknown) => actions.push(a)
    }
    const { posted } = await mountCanvas(win, props, overlay)
    expect(posted).toContainEqual(overlayPreviewMessage('confirm', true))
    act(() => mounted.root?.render(canvas({ ...props, overlayPreview: '' })))
    expect(posted.at(-1)).toEqual(overlayPreviewMessage('confirm', false))
    expect(actions).toEqual([])
  })

  it('asks to end the preview when another node is selected', async () => {
    const win = mountWindow()
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    /** Selections that asked for the preview to end. */
    const closed: string[] = []
    await mountCanvas(win, canvasProps('confirm', 'confirm', overlay, closed), overlay)
    expect(closed).toEqual([])
    act(() => mounted.root?.render(canvas(canvasProps('reload', 'confirm', overlay, closed))))
    expect(closed).toEqual(['reload'])
  })

  it('asks to end the preview when the preview reports the overlay closed', async () => {
    const win = mountWindow()
    /** Overlay stub the canvas renders the iframe into. */
    const overlay = overlayStub()
    /** Selections that asked for the preview to end. */
    const closed: string[] = []
    const { frameWin } = await mountCanvas(
      win,
      canvasProps('confirm', 'confirm', overlay, closed),
      overlay
    )
    act(() => {
      win.dispatchEvent(
        new win.MessageEvent('message', {
          data: { type: OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE, nodeId: 'confirm' },
          source: frameWin as never
        })
      )
    })
    expect(closed).toEqual(['confirm'])
  })
})
