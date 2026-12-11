// @vitest-environment jsdom
/**
 * Dev preview bridges: the editor's `postMessage` sets or clears one node's preview state and opens
 * or closes one overlay node, notifying only that node; malformed messages are ignored. The state
 * helpers merge preview attributes, classes and capability props only while a state is active.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearPreviewNodeStates,
  mergePreviewStateAttrs,
  mergePreviewStateClassName,
  PREVIEW_STATE_CLEAR_MESSAGE_TYPE,
  PREVIEW_STATE_MESSAGE_TYPE,
  resolvePreviewStateProps,
  setPreviewNodeState,
  usePreviewState
} from '../src/runtime/preview-state.ts'
import {
  PREVIEW_OPEN_CLOSED_MESSAGE_TYPE,
  PREVIEW_OPEN_MESSAGE_TYPE,
  previewOpenProps,
  subscribePreviewOpen,
  usePreviewOpenProps
} from '../src/runtime/preview-open.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
  clearPreviewNodeStates()
  vi.restoreAllMocks()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Delivers `data` to the window as an editor message, synchronously. */
function post(data: unknown): void {
  window.dispatchEvent(new window.MessageEvent('message', { data }))
}

/** Renders the preview state of `nodeId` and counts its renders in `renders`. */
function StateProbe(props: { readonly nodeId: string; readonly renders: Map<string, number> }) {
  /** Active preview state. */
  const state = usePreviewState(props.nodeId)
  props.renders.set(props.nodeId, (props.renders.get(props.nodeId) ?? 0) + 1)
  return <span data-node={props.nodeId}>{state ?? 'none'}</span>
}

/** Text of the probe of `nodeId`. */
function stateOf(root: IMounted, nodeId: string): string | null | undefined {
  return root.container.querySelector(`[data-node="${nodeId}"]`)?.textContent
}

describe('preview state messages', () => {
  it('sets, clears and clears-all node states, re-rendering only the affected node', async () => {
    /** Render counts per node. */
    const renders = new Map<string, number>()
    const root = await render(
      <>
        <StateProbe nodeId="a" renders={renders} />
        <StateProbe nodeId="b" renders={renders} />
      </>
    )
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'a', state: 'hover' }))
    expect(stateOf(root, 'a')).toBe('hover')
    expect(renders.get('b')).toBe(1)
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'a', state: '' }))
    expect(stateOf(root, 'a')).toBe('none')
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'b', state: 'loading' }))
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'a', state: 'empty' }))
    await flush(() => post({ type: PREVIEW_STATE_CLEAR_MESSAGE_TYPE }))
    expect([stateOf(root, 'a'), stateOf(root, 'b')]).toEqual(['none', 'none'])
  })

  it('ignores malformed messages and treats unknown or null states as cleared', async () => {
    /** Render counts per node. */
    const renders = new Map<string, number>()
    const root = await render(<StateProbe nodeId="n" renders={renders} />)
    await flush(() => {
      post(null)
      post('text')
      post({ type: 'other', nodeId: 'n', state: 'hover' })
      post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: '', state: 'hover' })
      post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 7, state: 'hover' })
    })
    expect(stateOf(root, 'n')).toBe('none')
    expect(renders.get('n')).toBe(1)
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'n', state: 'focus' }))
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'n', state: 'shaking' }))
    expect(stateOf(root, 'n')).toBe('none')
    await flush(() => setPreviewNodeState('n', 'disabled'))
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'n', state: 42 }))
    expect(stateOf(root, 'n')).toBe('none')
    await flush(() => setPreviewNodeState('n', 'disabled'))
    await flush(() => post({ type: PREVIEW_STATE_MESSAGE_TYPE, nodeId: 'n', state: null }))
    expect(stateOf(root, 'n')).toBe('none')
  })

  it('skips notification when the state does not change and when nothing is active', async () => {
    /** Render counts per node. */
    const renders = new Map<string, number>()
    await render(
      <>
        <StateProbe nodeId="s" renders={renders} />
        <StateProbe nodeId="s" renders={new Map()} />
      </>
    )
    await flush(() => clearPreviewNodeStates())
    await flush(() => setPreviewNodeState('s', 'hover'))
    /** Renders after the first change. */
    const after = renders.get('s')
    await flush(() => setPreviewNodeState('s', 'hover'))
    expect(renders.get('s')).toBe(after)
    await flush(() => setPreviewNodeState('s', null))
    expect(renders.get('s')).toBe((after ?? 0) + 1)
    // A node nobody watches can be set without listeners.
    setPreviewNodeState('unwatched', 'focus')
  })
})

describe('preview state helpers', () => {
  it('merges semantic attributes per state and keeps the base when inactive', () => {
    /** Base attributes. */
    const base = { id: 'x' }
    expect(mergePreviewStateAttrs(base, undefined)).toBe(base)
    expect(mergePreviewStateAttrs(base, 'disabled')).toEqual({
      id: 'x',
      'data-preview-state': 'disabled',
      'aria-disabled': true
    })
    expect(mergePreviewStateAttrs({ 'aria-disabled': false }, 'disabled')).toEqual({
      'aria-disabled': false,
      'data-preview-state': 'disabled'
    })
    expect(mergePreviewStateAttrs(undefined, 'loading')).toEqual({
      'data-preview-state': 'loading',
      'data-state': 'loading',
      'aria-busy': true
    })
    expect(mergePreviewStateAttrs(undefined, 'empty')).toEqual({
      'data-preview-state': 'empty',
      'data-state': 'empty'
    })
    expect(mergePreviewStateAttrs(undefined, 'hover')).toEqual({ 'data-preview-state': 'hover' })
  })

  it('appends the class declared for the active state', () => {
    expect(mergePreviewStateClassName('btn', undefined, { hover: 'ring' })).toBe('btn')
    expect(mergePreviewStateClassName('btn', 'hover')).toBe('btn')
    expect(mergePreviewStateClassName('btn', 'focus', { hover: 'ring' })).toBe('btn')
    expect(mergePreviewStateClassName('btn', 'hover', { hover: '  ' })).toBe('btn')
    expect(mergePreviewStateClassName('btn', 'hover', { hover: 'ring' })).toBe('btn ring')
    expect(mergePreviewStateClassName('', 'hover', { hover: 'ring' })).toBe('ring')
    expect(mergePreviewStateClassName(undefined, 'hover', { hover: 'ring' })).toBe('ring')
  })

  it('synthesizes capability props and explicit overrides only while active', () => {
    expect(resolvePreviewStateProps(undefined, { hover: { x: 1 } })).toBeUndefined()
    expect(resolvePreviewStateProps('disabled', undefined, { disabled: true })).toEqual({
      disabled: true
    })
    expect(resolvePreviewStateProps('disabled')).toBeUndefined()
    expect(resolvePreviewStateProps('loading', undefined, { loading: true })).toEqual({
      loading: true
    })
    expect(resolvePreviewStateProps('loading', undefined, { disabled: true })).toBeUndefined()
    expect(
      resolvePreviewStateProps('empty', undefined, {
        empty: true,
        rows: true,
        items: true,
        data: true
      })
    ).toEqual({ empty: true, rows: [], items: [], data: [] })
    expect(resolvePreviewStateProps('empty', undefined, {})).toBeUndefined()
    expect(
      resolvePreviewStateProps('hover', { hover: { variant: 'ghost' } }, { disabled: true })
    ).toEqual({ variant: 'ghost' })
    expect(
      resolvePreviewStateProps('empty', { empty: { rows: [1] } }, { rows: true, empty: true })
    ).toEqual({ empty: true, rows: [1] })
  })
})

/** Renders the open props of overlay `nodeId`. */
function OpenProbe(props: { readonly nodeId: string; readonly out: { current?: unknown } }) {
  /** Forced-open props while previewed. */
  const open = usePreviewOpenProps(props.nodeId)
  props.out.current = open
  return <span>{open === undefined ? 'closed' : 'open'}</span>
}

describe('preview overlay open messages', () => {
  it('opens and closes one overlay with stable props and ignores malformed messages', async () => {
    /** Latest open props. */
    const out: { current?: unknown } = {}
    const root = await render(<OpenProbe nodeId="dlg" out={out} />)
    expect(root.container.textContent).toBe('closed')
    await flush(() => {
      post(null)
      post({ type: 'other', nodeId: 'dlg', open: true })
      post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: '', open: true })
      post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 3, open: true })
    })
    expect(root.container.textContent).toBe('closed')
    await flush(() => post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'dlg', open: true }))
    expect(root.container.textContent).toBe('open')
    /** Props while open. */
    const first = out.current
    expect(previewOpenProps('dlg')).toBe(first)
    await flush(() => post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'dlg', open: true }))
    expect(out.current).toBe(first)
    await flush(() => post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'dlg', open: false }))
    expect(root.container.textContent).toBe('closed')
    expect(previewOpenProps('dlg')).toBeUndefined()
  })

  it('ends the preview and tells the editor when the overlay asks to close', async () => {
    /** Messages sent to the parent window. */
    const sent = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined)
    /** Latest open props. */
    const out: { current?: unknown } = {}
    const root = await render(<OpenProbe nodeId="sheet" out={out} />)
    await flush(() => post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'sheet', open: true }))
    /** Forced-open props handed to the overlay. */
    const props = previewOpenProps('sheet')
    await flush(() => props?.onOpenChange(true))
    expect(root.container.textContent).toBe('open')
    expect(sent).not.toHaveBeenCalled()
    await flush(() => props?.onOpenChange(false))
    expect(root.container.textContent).toBe('closed')
    expect(sent).toHaveBeenCalledWith(
      { type: PREVIEW_OPEN_CLOSED_MESSAGE_TYPE, nodeId: 'sheet' },
      '*'
    )
    // A stale close request after the preview ended does nothing.
    props?.onOpenChange(false)
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('notifies direct subscribers and tolerates a repeated unsubscribe', () => {
    /** Listener. */
    const listener = vi.fn()
    /** Unsubscribe of the listener. */
    const off = subscribePreviewOpen('menu', listener)
    post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'menu', open: true })
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    off()
    post({ type: PREVIEW_OPEN_MESSAGE_TYPE, nodeId: 'menu', open: false })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
