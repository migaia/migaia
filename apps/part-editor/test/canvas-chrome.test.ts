/**
 * The canvas chrome is composed in `pages/editor.json` around the `studio:canvas` frame leaf. The
 * canvas view gives the ruler ticks, the device frame width and label, the selection toolbar with
 * each action's disabled reason and the overlay-preview toggle, and the selection breadcrumbs
 * through slot owners. Every toolbar button sits in a tooltip and keeps its action and test id.
 */
import { describe, expect, it } from 'vitest'
import { computeCanvasView } from '../metadata/derives/canvas-view.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial, type IUiState } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly aria?: Readonly<Record<string, unknown>>
  readonly template?: unknown
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Collects the test ids of every node below `node` into `out`. */
function collectTestIds(node: unknown, out: Set<string>): Set<string> {
  if (Array.isArray(node)) {
    for (const entry of node) collectTestIds(entry, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** Test id of this node, when a plain string. */
  const testId = (node as IPageNode).props?.testId
  if (typeof testId === 'string') out.add(testId)
  for (const value of Object.values(node)) collectTestIds(value, out)
  return out
}

/** Pushes the id of every button below `node` that no tooltip trigger wraps into `out`. */
function collectUntipped(node: unknown, inTip: boolean, out: string[]): string[] {
  if (Array.isArray(node)) {
    for (const entry of node) collectUntipped(entry, inTip, out)
    return out
  }
  if (node === null || typeof node !== 'object') return out
  /** This node. */
  const entry = node as IPageNode
  /** True below a tooltip trigger. */
  const tipped = inTip || entry.part === 'shadcn:tooltip-trigger'
  if (!tipped && entry.part === 'shadcn:button') out.push(entry.id ?? '')
  for (const child of entry.children ?? []) collectUntipped(child, tipped, out)
  return out
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Dialog root part with an open prop and an open-change event, and a button part. */
const STATE = {
  units: [
    { kind: 'part', id: 'shadcn:stack', path: 'a', config: { kind: 'part', container: true } },
    {
      kind: 'part',
      id: 'shadcn:dialog',
      path: 'b',
      config: { kind: 'part', props: { open: 'boolean' }, events: ['openChange'], container: true }
    },
    { kind: 'part', id: 'shadcn:button', path: 'c', config: { kind: 'part' } }
  ]
} as unknown as IState

/** Page whose dialog holds a trigger node in a slot, followed by two buttons. */
const PAGE = {
  id: 'orders',
  route: '/orders',
  root: {
    id: 'layout',
    part: 'shadcn:stack',
    children: [
      {
        id: 'confirm',
        part: 'shadcn:dialog',
        slots: { trigger: { id: 'open-confirm', part: 'shadcn:button' } }
      },
      { id: 'reload', part: 'shadcn:button' },
      { id: 'save', part: 'shadcn:button' }
    ]
  }
} as unknown as IPage

/** Canvas view with `selected` and UI overrides. */
function canvasView(
  selected: string | undefined,
  options: { readonly ui?: Partial<IUiState>; readonly readOnly?: boolean } = {}
) {
  return computeCanvasView({
    draft: { page: PAGE, selected },
    project: {
      projectId: 'p',
      projects: options.readOnly === true ? [{ id: 'p', readOnly: true }] : [],
      state: STATE
    } as never,
    ui: { ...uiInitial, ...options.ui }
  })
}

/** Toolbar row of `action` in `view`. */
function tool(view: ReturnType<typeof canvasView>, action: string) {
  return view.tools.find((row) => row.action === action)
}

describe('canvas view', () => {
  it('lists the fixed ruler ticks', () => {
    expect(canvasView(undefined).rulers.map((row) => row.text)).toEqual([
      '0',
      '160',
      '320',
      '480',
      '640',
      '800',
      '960',
      '1120'
    ])
  })

  it('sizes the device frame and names its route and width', () => {
    /** Desktop view. */
    const desktop = canvasView(undefined)
    expect([desktop.deviceKey, desktop.frameLabel]).toEqual(['desktop', '/orders · 1280px'])
    expect(desktop.frameClass).toContain('w-[1280px]')
    /** Phone view. */
    const phone = canvasView(undefined, { ui: { deviceWidth: 'mobile' } })
    expect([phone.deviceKey, phone.frameLabel]).toEqual(['mobile', '/orders · 390px'])
    expect(phone.frameClass).toContain('w-[390px]')
  })

  it('shows the selection toolbar only for a selected node below the root', () => {
    expect(canvasView(undefined).hasToolbar).toBe(false)
    expect(canvasView('layout').hasToolbar).toBe(false)
    expect(canvasView('reload').hasToolbar).toBe(true)
  })

  it('keeps each toolbar action with its test id, mark and keys', () => {
    expect(
      canvasView('reload').tools.map((row) => [row.action, row.testId, row.mark, row.keys])
    ).toEqual([
      ['move-up', 'btn-node-move', '↑', '⌥↑'],
      ['move-down', 'btn-node-move-down', '↓', '⌥↓'],
      ['duplicate', 'btn-node-copy', '⧉', '⌘D'],
      ['wrap-fragment', 'btn-node-wrap-fragment', '▢', '⌘G'],
      ['delete', 'btn-node-delete', '×', '⌫']
    ])
  })

  it('explains why a move is disabled at either end of the siblings', () => {
    /** View of the middle button. */
    const middle = canvasView('reload')
    expect([tool(middle, 'move-up')?.disabled, tool(middle, 'move-down')?.disabled]).toEqual([
      false,
      false
    ])
    expect(tool(middle, 'move-up')?.hasReason).toBe(false)
    /** View of the last button. */
    const last = canvasView('save')
    expect([tool(last, 'move-down')?.disabled, tool(last, 'move-down')?.reason]).toEqual([
      true,
      studioMessages.en.alreadyLastSibling
    ])
    expect(tool(canvasView('confirm'), 'move-up')?.reason).toBe(
      studioMessages.en.alreadyFirstSibling
    )
  })

  it('locks every action of a read-only project with the read-only hint', () => {
    /** Read-only view. */
    const view = canvasView('reload', { readOnly: true })
    expect(view.tools.every((row) => row.disabled)).toBe(true)
    expect(tool(view, 'duplicate')?.reason).toBe(studioMessages.en.readOnlyHint)
  })

  it('offers the overlay-preview toggle only for an overlay part', () => {
    expect(tool(canvasView('reload'), 'overlay-preview')).toBeUndefined()
    /** View of the dialog with no open preview. */
    const closed = canvasView('confirm')
    expect([tool(closed, 'overlay-preview')?.pressed, closed.overlayNext]).toEqual([
      false,
      'confirm'
    ])
    /** View of the dialog previewed open. */
    const open = canvasView('confirm', { ui: { overlayPreview: 'confirm' } })
    expect([tool(open, 'overlay-preview')?.pressed, open.overlayNext]).toEqual([true, ''])
    expect(tool(open, 'overlay-preview')?.variant).toBe('secondary')
  })

  it('marks only the overlay toggle as a pressable toggle', () => {
    /** View of the dialog, which offers the toggle. */
    const view = canvasView('confirm')
    expect(tool(view, 'overlay-preview')?.ariaPressed).toBe(false)
    expect(
      view.tools.filter((row) => row.ariaPressed !== undefined).map((row) => row.action)
    ).toEqual(['overlay-preview'])
  })

  it('walks the breadcrumbs to a slot node through its owner', () => {
    /** View of the dialog trigger. */
    const view = canvasView('open-confirm')
    expect(view.breadcrumbs.map((row) => [row.id, row.showSeparator])).toEqual([
      ['layout', false],
      ['confirm', true],
      ['open-confirm', true]
    ])
    expect(view.breadcrumbs.at(-1)?.className).toContain('font-semibold')
    expect([view.hasPath, view.pageCrumb]).toEqual([true, 'orders'])
    expect(canvasView(undefined).hasPath).toBe(false)
  })
})

describe('canvas chrome page', () => {
  it('composes the chrome around the frame leaf and keeps its test ids', () => {
    expect(findNode(EDITOR_PAGE, 'canvas-stage')?.part).toBe('studio:canvas')
    /** Test ids in the canvas area. */
    const ids = collectTestIds(findNode(EDITOR_PAGE, 'canvas'), new Set())
    expect(
      [
        'canvas-rulers',
        'editor-readonly-banner',
        'canvas-device-frame',
        'canvas-selection-toolbar',
        'canvas-breadcrumbs'
      ].filter((id) => !ids.has(id))
    ).toEqual([])
    expect(findNode(EDITOR_PAGE, 'canvas-device-frame')?.data?.['device-width']).toEqual({
      derive: 'canvas-view',
      select: 'deviceKey'
    })
    expect(findNode(EDITOR_PAGE, 'canvas-tools')?.template).toEqual({
      rows: { derive: 'canvas-view', select: 'tools' },
      itemKey: 'key'
    })
  })

  it('exposes the pressed state only through the toggle field', () => {
    expect(findNode(EDITOR_PAGE, 'canvas-tool-button')?.aria).toEqual({
      label: { $item: 'label' },
      pressed: { $item: 'ariaPressed' }
    })
  })

  it('wraps every selection toolbar button in a tooltip', () => {
    expect(collectUntipped(findNode(EDITOR_PAGE, 'canvas-tools'), false, [])).toEqual([])
  })
})
