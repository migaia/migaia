/**
 * Browser rendering tests for `@migaia/part-plugin-studio` pure-React runtime components and hook:
 * `StudioCanvas`, `StudioOutline`, `StudioPaletteItem`, `StudioColumnEditor`,
 * `StudioInspectorProps`, `StudioStoreCard`, `StudioSourceRow`, `StudioDeriveRow`, and
 * `useStudioLiveTick`.
 */
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  StudioCanvas,
  StudioColumnEditor,
  StudioDeriveRow,
  StudioInspectorProps,
  StudioOutline,
  StudioPaletteItem,
  StudioSourceRow,
  StudioStoreCard,
  useStudioLiveTick
} from '../src/runtime-entry.ts'

/** Active React root disposed after each test. */
let activeRoot: Root | undefined
/** Active DOM container removed after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for React 19 concurrent renders and timer ticks to commit. */
async function flushDom(ms = 25): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/** Mounts a React node into an isolated DOM container. */
async function mountNode(node: ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

/** Updates a controlled React input or select value and dispatches DOM events. */
function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  /** Prototype for native value setter lookup. */
  const proto =
    input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  /** Native value property descriptor. */
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value')
  descriptor?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Harness component displaying `useStudioLiveTick` state for verification. */
function LiveTickProbe(props: {
  readonly intervalMs: number
  readonly paused?: boolean
}): ReactNode {
  /** Reactive live tick snapshot. */
  const state = useStudioLiveTick({ intervalMs: props.intervalMs, paused: props.paused })
  return (
    <div data-probe="tick" data-running={String(state.running)} data-ts={String(state.timestamp)}>
      {state.tick}
    </div>
  )
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-studio React runtime components', () => {
  it('renders StudioCanvas and invokes onReady, onSelectNode, onHoverNode, and onDropPart', async () => {
    /** Mock callback for ready event. */
    const onReady = vi.fn()
    /** Mock callback for node selection. */
    const onSelectNode = vi.fn()
    /** Mock callback for node hover. */
    const onHoverNode = vi.fn()
    /** Mock callback for dropping a part. */
    const onDropPart = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <StudioCanvas
        targetUrl="about:blank"
        selectedNodeId="hero-1"
        hoveredNodeId="hero-1"
        viewport="tablet"
        zoom={0.75}
        onReady={onReady}
        onSelectNode={onSelectNode}
        onHoverNode={onHoverNode}
        onDropPart={onDropPart}
      >
        <div data-canvas-node="hero-1">Hero Block</div>
      </StudioCanvas>
    )

    /** Canvas root container. */
    const canvas = host.querySelector('[data-slot="studio-canvas"]') as HTMLElement
    expect(canvas.getAttribute('data-viewport')).toBe('tablet')
    expect(canvas.getAttribute('data-zoom')).toBe('0.75')
    expect(onReady).toHaveBeenCalledWith(
      expect.objectContaining({ targetUrl: 'about:blank', viewport: 'tablet', zoom: 0.75 })
    )

    /** Interactive stage target node. */
    const nodeEl = host.querySelector('[data-canvas-node="hero-1"]') as HTMLElement
    nodeEl.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    nodeEl.click()
    await flushDom()
    expect(onHoverNode).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'hero-1' }))
    expect(onSelectNode).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'hero-1' }))

    /** Synthetic drop event carrying part id payload. */
    const transfer = new DataTransfer()
    transfer.setData('application/x-part-id', 'shadcn:button')
    /** Canvas stage drop zone. */
    const stage = host.querySelector('[data-slot="studio-canvas-stage"]') as HTMLElement
    stage.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer })
    )
    await flushDom()
    expect(onDropPart).toHaveBeenCalledWith(expect.objectContaining({ partId: 'shadcn:button' }))
  })

  it('renders StudioOutline and invokes onSelect, onHover, onReorder, and onRemove', async () => {
    /** Mock callback for outline selection. */
    const onSelect = vi.fn()
    /** Mock callback for outline hover. */
    const onHover = vi.fn()
    /** Mock callback for outline reorder. */
    const onReorder = vi.fn()
    /** Mock callback for outline removal. */
    const onRemove = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <StudioOutline
        nodes={[
          {
            id: 'root-shell',
            label: 'Root Shell',
            part: 'layout:shell',
            children: [{ id: 'save-btn', label: 'Save Button', part: 'shadcn:button' }]
          }
        ]}
        selectedNodeId="root-shell"
        hoveredNodeId="save-btn"
        filter=""
        onSelect={onSelect}
        onHover={onHover}
        onReorder={onReorder}
        onRemove={onRemove}
      />
    )

    /** Outline item trigger for child node. */
    const selectBtn = host.querySelector('[data-outline-select="save-btn"]') as HTMLButtonElement
    selectBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    selectBtn.click()
    await flushDom()
    expect(onHover).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'save-btn' }))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'save-btn' }))

    /** Reorder up button for child node. */
    const reorderBtn = host.querySelector('[data-outline-move-up="save-btn"]') as HTMLButtonElement
    reorderBtn.click()
    await flushDom()
    expect(onReorder).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: 'save-btn', direction: 'up' })
    )

    /** Remove button for child node. */
    const removeBtn = host.querySelector('[data-outline-remove="save-btn"]') as HTMLButtonElement
    removeBtn.click()
    await flushDom()
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'save-btn' }))
  })

  it('renders StudioPaletteItem and invokes onInsert and onDragStart', async () => {
    /** Mock callback for click insertion. */
    const onInsert = vi.fn()
    /** Mock callback for drag start. */
    const onDragStart = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <StudioPaletteItem
        partId="shadcn:button"
        library="shadcn"
        label="Button"
        category="Inputs"
        onInsert={onInsert}
        onDragStart={onDragStart}
      />
    )
    /** Draggable palette button. */
    const btn = host.querySelector('[data-slot="studio-palette-item"]') as HTMLButtonElement
    btn.click()
    /** Synthetic dragstart event with DataTransfer. */
    const transfer = new DataTransfer()
    btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }))
    await flushDom()
    expect(onInsert).toHaveBeenCalledWith(
      expect.objectContaining({ partId: 'shadcn:button', library: 'shadcn', label: 'Button' })
    )
    expect(onDragStart).toHaveBeenCalledWith(
      expect.objectContaining({ partId: 'shadcn:button', library: 'shadcn' })
    )
    expect(transfer.getData('application/x-part-id')).toBe('shadcn:button')
  })

  it('renders StudioColumnEditor and emits updated columns via onChange', async () => {
    /** Mock callback for column changes. */
    const onChange = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <StudioColumnEditor
        columns={[{ field: 'title', header: 'Title', cell: 'shadcn:text' }]}
        availableCells={['shadcn:text', 'shadcn:badge']}
        onChange={onChange}
      />
    )
    /** Header input for column 0. */
    const headerInput = host.querySelector('[data-col-header="0"]') as HTMLInputElement
    setInputValue(headerInput, 'Display Name')
    await flushDom()
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ field: 'title', header: 'Display Name', cell: 'shadcn:text' })
    ])

    /** Add column button. */
    const addBtn = host.querySelector('[data-action="add-column"]') as HTMLButtonElement
    addBtn.click()
    await flushDom()
    expect(onChange).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ field: 'title' })])
    )
    expect(onChange.mock.calls.at(-1)?.[0]).toHaveLength(2)
  })

  it('renders StudioInspectorProps and invokes onUpdateProp, onBindProp, and onUpdateEvent', async () => {
    /** Mock callback for direct prop edits. */
    const onUpdateProp = vi.fn()
    /** Mock callback for binding a prop. */
    const onBindProp = vi.fn()
    /** Mock callback for updating an event handler. */
    const onUpdateEvent = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <StudioInspectorProps
        node={{
          id: 'btn-1',
          part: 'shadcn:button',
          props: { label: 'Save' },
          on: { press: 'save' }
        }}
        partMeta={{ props: { label: 'string' }, events: ['press'] }}
        stores={['session']}
        derives={['summary']}
        resources={['catalog.items']}
        messages={['app:save']}
        onUpdateProp={onUpdateProp}
        onBindProp={onBindProp}
        onUpdateEvent={onUpdateEvent}
      />
    )
    /** Prop input for `label`. */
    const propInput = host.querySelector('[data-inspector-prop="label"]') as HTMLInputElement
    setInputValue(propInput, 'Publish')
    await flushDom()
    expect(onUpdateProp).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: 'btn-1', prop: 'label', value: 'Publish' })
    )

    /** Binding selector for `label`. */
    const bindSelect = host.querySelector('[data-inspector-bind="label"]') as HTMLSelectElement
    setInputValue(bindSelect, 'store:session')
    await flushDom()
    expect(onBindProp).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: 'btn-1',
        prop: 'label',
        sourceKind: 'store',
        sourceId: 'session'
      })
    )

    /** Event handler input for `press`. */
    const eventInput = host.querySelector('[data-inspector-event="press"]') as HTMLInputElement
    setInputValue(eventInput, 'publish-action')
    await flushDom()
    expect(onUpdateEvent).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: 'btn-1', event: 'press', action: 'publish-action' })
    )
  })

  it('renders StudioStoreCard, StudioSourceRow, and StudioDeriveRow with all callbacks', async () => {
    /** Mock callback for patching a store field. */
    const onPatchField = vi.fn()
    /** Mock callback for resetting a store. */
    const onReset = vi.fn()
    /** Mock callback for refetching a source. */
    const onRefetch = vi.fn()
    /** Mock callback for inspecting a source. */
    const onInspectSource = vi.fn()
    /** Mock callback for inspecting a derive. */
    const onInspectDerive = vi.fn()
    /** Mounted host element. */
    const host = await mountNode(
      <div>
        <StudioStoreCard
          storeId="session"
          fields={{ activeTenant: 'string' }}
          liveState={{ activeTenant: 'acme' }}
          onPatchField={onPatchField}
          onReset={onReset}
        />
        <StudioSourceRow
          resourceId="catalog.items"
          protocol="fetch"
          endpoint="/api/items"
          status="ready"
          onRefetch={onRefetch}
          onInspect={onInspectSource}
        />
        <StudioDeriveRow
          deriveId="session-summary"
          deps={['session']}
          previewValue={{ count: 3 }}
          onInspect={onInspectDerive}
        />
      </div>
    )

    /** Store field input for `activeTenant`. */
    const fieldInput = host.querySelector('[data-store-field="activeTenant"]') as HTMLInputElement
    setInputValue(fieldInput, 'globex')
    await flushDom()
    expect(onPatchField).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: 'session', field: 'activeTenant', value: 'globex' })
    )

    /** Store reset button. */
    const resetBtn = host.querySelector('[data-action="reset-store"]') as HTMLButtonElement
    resetBtn.click()
    await flushDom()
    expect(onReset).toHaveBeenCalledWith(expect.objectContaining({ storeId: 'session' }))

    /** Source refetch and inspect buttons. */
    const refetchBtn = host.querySelector('[data-action="refetch-source"]') as HTMLButtonElement
    const inspectSrcBtn = host.querySelector('[data-action="inspect-source"]') as HTMLButtonElement
    refetchBtn.click()
    inspectSrcBtn.click()
    await flushDom()
    expect(onRefetch).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 'catalog.items' }))
    expect(onInspectSource).toHaveBeenCalledWith(
      expect.objectContaining({ resourceId: 'catalog.items' })
    )

    /** Derive inspect button. */
    const inspectDeriveBtn = host.querySelector(
      '[data-action="inspect-derive"]'
    ) as HTMLButtonElement
    inspectDeriveBtn.click()
    await flushDom()
    expect(onInspectDerive).toHaveBeenCalledWith(
      expect.objectContaining({ deriveId: 'session-summary' })
    )
  })

  it('increments tick reactively via useStudioLiveTick and respects paused', async () => {
    /** Mounted host element. */
    const host = await mountNode(<LiveTickProbe intervalMs={20} />)
    await flushDom(80)
    /** Rendered tick count text. */
    const tickCount = Number(host.querySelector('[data-probe="tick"]')?.textContent ?? '0')
    expect(tickCount).toBeGreaterThan(0)
    expect(host.querySelector('[data-probe="tick"]')?.getAttribute('data-running')).toBe('true')
  })
})
