/**
 * Pure React runtime studio components and hook exported by `@migaia/part-plugin-studio` for
 * generated TSX code: `StudioCanvas`, `StudioOutline`, `StudioPaletteItem`, `StudioColumnEditor`,
 * `StudioInspectorProps`, `StudioStoreCard`, `StudioSourceRow`, `StudioDeriveRow`, and
 * `useStudioLiveTick`. Depends exclusively on `react` with zero blueprint interpreter or
 * `@migaia/part-host` imports.
 */
import {
  useEffect,
  useState,
  type CSSProperties,
  type Dispatch,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
  type SetStateAction
} from 'react'

/** Safe HTML/ARIA/data attributes forwarded onto a studio root element. */
export type IStudioAttrs = Readonly<Record<string, unknown>>

/** Common layout/accessibility props shared across all studio runtime components. */
export type IStudioBaseProps = {
  /** Optional nested child content. */
  readonly children?: ReactNode
  /** Optional CSS class names applied to the root element. */
  readonly className?: string
  /** Optional inline styles merged onto the root element. */
  readonly style?: CSSProperties
  /** Optional `aria-*` and `data-*` attributes emitted by codegen. */
  readonly attrs?: IStudioAttrs
}

/** Supported canvas viewport presets. */
export type IStudioViewport = 'desktop' | 'tablet' | 'mobile'

/** Payload emitted by node selection, hover, and removal events. */
export type IStudioNodeRefEvent = {
  /** Target node id. */
  readonly nodeId: string
}

/** Payload emitted by `StudioCanvas` `onDropPart`. */
export type IStudioDropPartEvent = {
  /** Dropped part id (e.g. `'shadcn:button'`). */
  readonly partId: string
  /** Optional target container node id under the drop point. */
  readonly targetNodeId?: string
  /** Relative horizontal coordinate within the stage. */
  readonly x: number
  /** Relative vertical coordinate within the stage. */
  readonly y: number
}

/** Payload emitted by `StudioCanvas` `onReady`. */
export type IStudioCanvasReadyEvent = {
  /** Preview target URL if provided. */
  readonly targetUrl: string
  /** Active viewport preset. */
  readonly viewport: IStudioViewport
  /** Active zoom factor. */
  readonly zoom: number
}

/** Props for `StudioCanvas` (`studio:canvas`). */
export type IStudioCanvasProps = IStudioBaseProps & {
  /** Optional preview iframe URL. */
  readonly targetUrl?: unknown
  /** Currently selected node id. */
  readonly selectedNodeId?: unknown
  /** Currently hovered node id. */
  readonly hoveredNodeId?: unknown
  /** Viewport preset (`'desktop'`, `'tablet'`, `'mobile'`). */
  readonly viewport?: unknown
  /** Zoom scale multiplier (default `1`). */
  readonly zoom?: unknown
  /** Invoked when a canvas node is selected. */
  readonly onSelectNode?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Invoked when a canvas node is hovered. */
  readonly onHoverNode?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Invoked when a palette part is dropped onto the canvas. */
  readonly onDropPart?: (detail: IStudioDropPartEvent) => void | Promise<void>
  /** Invoked once the canvas surface is ready. */
  readonly onReady?: (detail: IStudioCanvasReadyEvent) => void | Promise<void>
}

/** Tree node record rendered in `StudioOutline`. */
export type IStudioOutlineNode = {
  /** Unique node id. */
  readonly id: string
  /** Optional display label. */
  readonly label?: string
  /** Optional part type id. */
  readonly part?: string
  /** Optional child outline nodes. */
  readonly children?: readonly IStudioOutlineNode[]
}

/** Payload emitted by `StudioOutline` `onReorder`. */
export type IStudioReorderEvent = {
  /** Moved node id. */
  readonly nodeId: string
  /** Move direction (`'up'` or `'down'`). */
  readonly direction: 'up' | 'down'
  /** Flat outline index of the node prior to move. */
  readonly index: number
}

/** Props for `StudioOutline` (`studio:outline`). */
export type IStudioOutlineProps = IStudioBaseProps & {
  /** Root outline nodes array or resource snapshot. */
  readonly nodes?: unknown
  /** Currently selected node id. */
  readonly selectedNodeId?: unknown
  /** Currently hovered node id. */
  readonly hoveredNodeId?: unknown
  /** Optional case-insensitive text filter. */
  readonly filter?: unknown
  /** Invoked when an outline node is selected. */
  readonly onSelect?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Invoked when an outline node is hovered. */
  readonly onHover?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Invoked when an outline node is reordered. */
  readonly onReorder?: (detail: IStudioReorderEvent) => void | Promise<void>
  /** Invoked when an outline node is removed. */
  readonly onRemove?: (detail: IStudioNodeRefEvent) => void | Promise<void>
}

/** Payload emitted by `StudioPaletteItem` `onInsert` and `onDragStart`. */
export type IStudioPaletteEvent = {
  /** Namespaced part id (e.g. `'shadcn:button'`). */
  readonly partId: string
  /** Library namespace (e.g. `'shadcn'`). */
  readonly library: string
  /** Human-readable display label. */
  readonly label: string
  /** Palette category name. */
  readonly category: string
}

/** Props for `StudioPaletteItem` (`studio:palette-item`). */
export type IStudioPaletteItemProps = IStudioBaseProps & {
  /** Namespaced part id. */
  readonly partId?: unknown
  /** Library namespace. */
  readonly library?: unknown
  /** Display label. */
  readonly label?: unknown
  /** Category grouping label. */
  readonly category?: unknown
  /** Invoked when clicking the item to insert. */
  readonly onInsert?: (detail: IStudioPaletteEvent) => void | Promise<void>
  /** Invoked when dragging the item begins. */
  readonly onDragStart?: (detail: IStudioPaletteEvent) => void | Promise<void>
}

/** Column descriptor edited by `StudioColumnEditor`. */
export type IStudioColumnDef = {
  /** Data field key bound to this column. */
  readonly field: string
  /** Header text displayed for this column. */
  readonly header: string
  /** Optional custom cell part id. */
  readonly cell?: string
}

/** Props for `StudioColumnEditor` (`studio:column-editor`). */
export type IStudioColumnEditorProps = IStudioBaseProps & {
  /** Current column definitions array. */
  readonly columns?: unknown
  /** Available custom cell part ids. */
  readonly availableCells?: unknown
  /** Invoked with the updated columns list on any edit. */
  readonly onChange?: (columns: readonly IStudioColumnDef[]) => void | Promise<void>
}

/** Payload emitted by `StudioInspectorProps` `onUpdateProp`. */
export type IStudioUpdatePropEvent = {
  /** Inspected node id. */
  readonly nodeId: string
  /** Prop name being edited. */
  readonly prop: string
  /** New literal prop value. */
  readonly value: string
}

/** Payload emitted by `StudioInspectorProps` `onBindProp`. */
export type IStudioBindPropEvent = {
  /** Inspected node id. */
  readonly nodeId: string
  /** Prop name being bound. */
  readonly prop: string
  /** Binding source kind (`'store' | 'derive' | 'resource' | 'message'`). */
  readonly sourceKind: string
  /** Binding source id. */
  readonly sourceId: string
}

/** Payload emitted by `StudioInspectorProps` `onUpdateEvent`. */
export type IStudioUpdateEventPayload = {
  /** Inspected node id. */
  readonly nodeId: string
  /** Event name being configured. */
  readonly event: string
  /** Effect or action expression bound to the event. */
  readonly action: string
}

/** Props for `StudioInspectorProps` (`studio:inspector-props`). */
export type IStudioInspectorProps = IStudioBaseProps & {
  /** Selected node metadata object. */
  readonly node?: unknown
  /** Part metadata describing declared props and events. */
  readonly partMeta?: unknown
  /** Available store ids. */
  readonly stores?: unknown
  /** Available derive ids. */
  readonly derives?: unknown
  /** Available resource ids. */
  readonly resources?: unknown
  /** Available i18n message keys. */
  readonly messages?: unknown
  /** Invoked when editing a literal prop value. */
  readonly onUpdateProp?: (detail: IStudioUpdatePropEvent) => void | Promise<void>
  /** Invoked when binding a prop to a reactive source. */
  readonly onBindProp?: (detail: IStudioBindPropEvent) => void | Promise<void>
  /** Invoked when editing an event handler target. */
  readonly onUpdateEvent?: (detail: IStudioUpdateEventPayload) => void | Promise<void>
}

/** Payload emitted by `StudioStoreCard` `onPatchField`. */
export type IStudioPatchFieldEvent = {
  /** Owning store id. */
  readonly storeId: string
  /** Store field name patched. */
  readonly field: string
  /** Updated field value. */
  readonly value: string
}

/** Payload emitted by `StudioStoreCard` `onReset`. */
export type IStudioStoreResetEvent = {
  /** Store id requested to reset. */
  readonly storeId: string
}

/** Props for `StudioStoreCard` (`studio:store-card`). */
export type IStudioStoreCardProps = IStudioBaseProps & {
  /** Store identifier. */
  readonly storeId?: unknown
  /** Declared field schema map. */
  readonly fields?: unknown
  /** Current live runtime state map. */
  readonly liveState?: unknown
  /** Invoked when editing a live store field value. */
  readonly onPatchField?: (detail: IStudioPatchFieldEvent) => void | Promise<void>
  /** Invoked when clicking reset. */
  readonly onReset?: (detail: IStudioStoreResetEvent) => void | Promise<void>
}

/** Payload emitted by `StudioSourceRow` `onRefetch` and `onInspect`. */
export type IStudioSourceRowEvent = {
  /** Resource identifier. */
  readonly resourceId: string
  /** Transport protocol (`'fetch' | 'xhr' | 'ws' | 'sse'`). */
  readonly protocol: string
  /** Resource endpoint URL. */
  readonly endpoint: string
}

/** Props for `StudioSourceRow` (`studio:source-row`). */
export type IStudioSourceRowProps = IStudioBaseProps & {
  /** Resource identifier. */
  readonly resourceId?: unknown
  /** Resource transport protocol (`'fetch' | 'xhr' | 'ws' | 'sse'`). */
  readonly protocol?: unknown
  /** Resource endpoint URL. */
  readonly endpoint?: unknown
  /** Resource health/load status label. */
  readonly status?: unknown
  /** Invoked when clicking refetch. */
  readonly onRefetch?: (detail: IStudioSourceRowEvent) => void | Promise<void>
  /** Invoked when clicking inspect. */
  readonly onInspect?: (detail: IStudioSourceRowEvent) => void | Promise<void>
}

/** Payload emitted by `StudioDeriveRow` `onInspect`. */
export type IStudioDeriveRowEvent = {
  /** Derive identifier. */
  readonly deriveId: string
  /** Dependent store ids. */
  readonly deps: readonly string[]
  /** Current preview output value. */
  readonly previewValue: unknown
}

/** Props for `StudioDeriveRow` (`studio:derive-row`). */
export type IStudioDeriveRowProps = IStudioBaseProps & {
  /** Derive identifier. */
  readonly deriveId?: unknown
  /** List of upstream store/dependency ids. */
  readonly deps?: unknown
  /** Computed preview value object or primitive. */
  readonly previewValue?: unknown
  /** Invoked when clicking inspect. */
  readonly onInspect?: (detail: IStudioDeriveRowEvent) => void | Promise<void>
}

/** Options accepted by `useStudioLiveTick(options)`. */
export type IStudioLiveTickOptions = {
  /** Tick interval in milliseconds (default `1000`). */
  readonly intervalMs?: number
  /** When true, pauses interval increments (default `false`). */
  readonly paused?: boolean
}

/** Reactive tick snapshot returned by `useStudioLiveTick`. */
export type IStudioLiveTickSnapshot = {
  /** Monotonic tick counter starting at `0`. */
  readonly tick: number
  /** Epoch timestamp (ms) of the latest tick. */
  readonly timestamp: number
  /** Whether the tick timer is actively running. */
  readonly running: boolean
}

/** Flattened outline entry produced by iterative O(n) tree traversal. */
type IFlatOutlineItem = {
  /** Normalized node descriptor. */
  readonly node: IStudioOutlineNode
  /** Nesting depth starting at `0`. */
  readonly depth: number
}

/** Viewport width map by preset name. */
const VIEWPORT_WIDTH: Readonly<Record<IStudioViewport, string>> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '390px'
}

/** Extracts safe `aria-*`, `data-*`, `id`, `role`, and `title` DOM attributes in O(n). */
function pickDomAttrs(attrs: IStudioAttrs | undefined): Record<string, string | number | boolean> {
  if (!attrs) return {}
  /** Filtered DOM-safe attribute map. */
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue
    if (
      key.startsWith('aria-') ||
      key.startsWith('data-') ||
      key === 'id' ||
      key === 'role' ||
      key === 'title'
    ) {
      out[key] =
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? value
          : String(value)
    }
  }
  return out
}

/** Coerces an unknown bound prop value to a string (empty when undefined/null). */
function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

/** Normalizes an unknown object prop to a plain record (empty object fallback). */
function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>
  }
  return {}
}

/** Unwraps an array or resource snapshot into a plain array of items. */
function unwrapArray(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value
  if (value !== null && typeof value === 'object' && 'data' in value) {
    /** Inner resource data field. */
    const inner = (value as Record<string, unknown>).data
    if (Array.isArray(inner)) return inner
  }
  return []
}

/** Normalizes an unknown array of strings or `{ id }` records to string identifiers in O(n). */
function normalizeStringList(raw: unknown): readonly string[] {
  /** Unwrapped raw entries. */
  const items = unwrapArray(raw)
  /** Output identifier strings. */
  const out: string[] = []
  for (const item of items) {
    if (typeof item === 'string' && item !== '') {
      out.push(item)
    } else if (item !== null && typeof item === 'object') {
      /** Candidate object entry. */
      const rec = item as Record<string, unknown>
      /** Extracted id string. */
      const id = asText(rec.id ?? rec.name ?? rec.key)
      if (id !== '') out.push(id)
    }
  }
  return out
}

/** Normalizes a canvas viewport preset value. */
function resolveViewport(value: unknown): IStudioViewport {
  if (value === 'tablet' || value === 'mobile') return value
  return 'desktop'
}

/** Normalizes a canvas zoom multiplier to a positive finite number (default `1`). */
function resolveZoom(value: unknown): number {
  /** Parsed numeric zoom value. */
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

/** Resolves the nearest `[data-canvas-node]` ancestor id from a DOM event target. */
function findCanvasNodeId(target: EventTarget | null): string | undefined {
  if (!(target instanceof Element)) return undefined
  /** Closest element annotated with `data-canvas-node`. */
  const matched = target.closest('[data-canvas-node]')
  /** Node identifier attribute value. */
  const id = matched?.getAttribute('data-canvas-node')
  return id ? id : undefined
}

/** Safely serializes a preview value for human inspection without throwing on circular refs. */
function formatPreviewValue(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/** Flattens a tree of outline nodes iteratively in O(n) with cycle protection. */
function flattenOutlineNodes(raw: unknown, filterText: string): readonly IFlatOutlineItem[] {
  /** Unwrapped top-level nodes. */
  const roots = unwrapArray(raw)
  /** Explicit DFS stack holding `(rawNode, depth)` pairs. */
  const stack: Array<{ readonly raw: unknown; readonly depth: number }> = []
  for (let i = roots.length - 1; i >= 0; i -= 1) {
    stack.push({ raw: roots[i], depth: 0 })
  }
  /** Visited object references preventing cycles. */
  const visited = new Set<object>()
  /** Normalized case-insensitive search needle. */
  const needle = filterText.trim().toLowerCase()
  /** Resulting flat outline list. */
  const out: IFlatOutlineItem[] = []
  /** Fallback sequence counter for nodes without explicit ids. */
  let seq = 0

  while (stack.length > 0) {
    /** Next item popped from DFS stack. */
    const current = stack.pop()!
    if (current.raw === null || typeof current.raw !== 'object') continue
    if (visited.has(current.raw)) continue
    visited.add(current.raw)
    /** Raw node record. */
    const rec = current.raw as Record<string, unknown>
    /** Normalized node id. */
    const id = asText(rec.id) || `node-${seq}`
    seq += 1
    /** Normalized node label. */
    const label = asText(rec.label ?? rec.title ?? rec.part) || id
    /** Normalized part id. */
    const part = asText(rec.part) || undefined
    /** Normalized child array if present. */
    const children = Array.isArray(rec.children) ? rec.children : []
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push({ raw: children[i], depth: current.depth + 1 })
    }
    /** Whether the node matches the active text filter. */
    const matches =
      needle === '' ||
      id.toLowerCase().includes(needle) ||
      label.toLowerCase().includes(needle) ||
      (part ?? '').toLowerCase().includes(needle)
    if (matches) {
      out.push({ node: { id, label, part }, depth: current.depth })
    }
  }
  return out
}

/** Normalizes raw column entries for `StudioColumnEditor` in O(n). */
function normalizeColumns(raw: unknown): readonly IStudioColumnDef[] {
  /** Unwrapped raw column entries. */
  const items = unwrapArray(raw)
  /** Output column list. */
  const out: IStudioColumnDef[] = []
  for (let i = 0; i < items.length; i += 1) {
    /** Current raw entry. */
    const item = items[i]
    if (item !== null && typeof item === 'object') {
      /** Column object record. */
      const rec = item as Record<string, unknown>
      /** Column field key. */
      const field = asText(rec.field) || `col_${i}`
      out.push({
        field,
        header: asText(rec.header) || field,
        cell: asText(rec.cell) || undefined
      })
    }
  }
  return out
}

/** Dispatches a stage click event to `onSelectNode` when a `[data-canvas-node]` target is hit. */
function dispatchStageClick(
  event: MouseEvent<HTMLDivElement>,
  onSelectNode: IStudioCanvasProps['onSelectNode']
): void {
  /** Resolved target node id from DOM attributes. */
  const nodeId = findCanvasNodeId(event.target)
  if (nodeId !== undefined) void onSelectNode?.({ nodeId })
}

/** Dispatches a stage hover event to `onHoverNode` when a `[data-canvas-node]` target is hit. */
function dispatchStageHover(
  event: MouseEvent<HTMLDivElement>,
  onHoverNode: IStudioCanvasProps['onHoverNode']
): void {
  /** Resolved hovered node id from DOM attributes. */
  const nodeId = findCanvasNodeId(event.target)
  if (nodeId !== undefined) void onHoverNode?.({ nodeId })
}

/** Dispatches a stage drop event to `onDropPart` with coordinates relative to the stage box. */
function dispatchStageDrop(
  event: DragEvent<HTMLDivElement>,
  onDropPart: IStudioCanvasProps['onDropPart']
): void {
  event.preventDefault()
  /** Dropped part id read from drag dataTransfer. */
  const partId =
    event.dataTransfer?.getData('application/x-part-id') ||
    event.dataTransfer?.getData('text/plain') ||
    ''
  if (partId === '') return
  /** Bounding rectangle used to compute stage-relative coordinates. */
  const rect = event.currentTarget.getBoundingClientRect()
  /** Optional target node under the drop cursor. */
  const targetNodeId = findCanvasNodeId(event.target)
  void onDropPart?.({
    partId,
    targetNodeId,
    x: Math.round(event.clientX - rect.left),
    y: Math.round(event.clientY - rect.top)
  })
}

/** Interactive preview and drop-target canvas (`studio:canvas`). */
export function StudioCanvas(props: IStudioCanvasProps): ReactNode {
  /** Target preview URL string. */
  const targetUrl = asText(props.targetUrl)
  /** Selected node id string. */
  const selectedNodeId = asText(props.selectedNodeId)
  /** Hovered node id string. */
  const hoveredNodeId = asText(props.hoveredNodeId)
  /** Resolved viewport preset. */
  const viewport = resolveViewport(props.viewport)
  /** Resolved zoom scale factor. */
  const zoom = resolveZoom(props.zoom)

  useEffect(() => {
    void props.onReady?.({ targetUrl, viewport, zoom })
  }, [targetUrl, viewport, zoom, props.onReady])

  return (
    <section
      aria-label="Studio Canvas"
      data-slot="studio-canvas"
      data-viewport={viewport}
      data-zoom={zoom}
      data-selected-node={selectedNodeId}
      data-hovered-node={hoveredNodeId}
      className={props.className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '100%',
        overflow: 'auto',
        ...props.style
      }}
      {...pickDomAttrs(props.attrs)}
    >
      <div
        data-slot="studio-canvas-stage"
        style={{
          position: 'relative',
          width: VIEWPORT_WIDTH[viewport],
          transform: zoom === 1 ? undefined : `scale(${zoom})`,
          transformOrigin: 'top center'
        }}
        onClick={(event) => dispatchStageClick(event, props.onSelectNode)}
        onMouseOver={(event) => dispatchStageHover(event, props.onHoverNode)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => dispatchStageDrop(event, props.onDropPart)}
      >
        {targetUrl !== '' ? (
          <iframe
            title="Studio Canvas Preview"
            src={targetUrl}
            data-slot="studio-canvas-frame"
            style={{ width: '100%', minHeight: '400px', border: 0 }}
          />
        ) : null}
        {props.children}
      </div>
    </section>
  )
}

/** Props for one flattened row inside `StudioOutline`. */
type IOutlineRowProps = {
  /** Flattened outline node entry. */
  readonly item: IFlatOutlineItem
  /** Flat row index. */
  readonly index: number
  /** Whether this row is selected. */
  readonly selected: boolean
  /** Whether this row is hovered. */
  readonly hovered: boolean
  /** Selection callback. */
  readonly onSelect?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Hover callback. */
  readonly onHover?: (detail: IStudioNodeRefEvent) => void | Promise<void>
  /** Reorder callback. */
  readonly onReorder?: (detail: IStudioReorderEvent) => void | Promise<void>
  /** Remove callback. */
  readonly onRemove?: (detail: IStudioNodeRefEvent) => void | Promise<void>
}

/** Single outline tree row extracted to module scope for one-level callbacks. */
function OutlineTreeRow(props: IOutlineRowProps): ReactNode {
  /** Node identifier shorthand. */
  const nodeId = props.item.node.id
  return (
    <li
      role="treeitem"
      aria-selected={props.selected}
      data-outline-node={nodeId}
      data-hovered={props.hovered ? 'true' : 'false'}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: `${props.item.depth * 14}px`,
        gap: '6px'
      }}
    >
      <button
        type="button"
        data-outline-select={nodeId}
        onClick={() => {
          void props.onSelect?.({ nodeId })
        }}
        onMouseOver={() => {
          void props.onHover?.({ nodeId })
        }}
      >
        <span>{props.item.node.label ?? nodeId}</span>
        {props.item.node.part ? <small> ({props.item.node.part})</small> : null}
      </button>
      <span style={{ display: 'flex', gap: '4px' }}>
        <button
          type="button"
          aria-label={`Move ${nodeId} up`}
          data-outline-move-up={nodeId}
          onClick={() => {
            void props.onReorder?.({ nodeId, direction: 'up', index: props.index })
          }}
        >
          Up
        </button>
        <button
          type="button"
          aria-label={`Move ${nodeId} down`}
          data-outline-move-down={nodeId}
          onClick={() => {
            void props.onReorder?.({ nodeId, direction: 'down', index: props.index })
          }}
        >
          Down
        </button>
        <button
          type="button"
          aria-label={`Remove ${nodeId}`}
          data-outline-remove={nodeId}
          onClick={() => {
            void props.onRemove?.({ nodeId })
          }}
        >
          Remove
        </button>
      </span>
    </li>
  )
}

/** Hierarchical page-node outline tree (`studio:outline`). */
export function StudioOutline(props: IStudioOutlineProps): ReactNode {
  /** Selected node id string. */
  const selectedNodeId = asText(props.selectedNodeId)
  /** Hovered node id string. */
  const hoveredNodeId = asText(props.hoveredNodeId)
  /** Active text filter string. */
  const filterText = asText(props.filter)
  /** Flattened visible tree rows. */
  const flatItems = flattenOutlineNodes(props.nodes, filterText)

  return (
    <nav
      aria-label="Outline"
      data-slot="studio-outline"
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '4px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <ul role="tree" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {flatItems.map((item, index) => (
          <OutlineTreeRow
            key={item.node.id}
            item={item}
            index={index}
            selected={item.node.id === selectedNodeId}
            hovered={item.node.id === hoveredNodeId}
            onSelect={props.onSelect}
            onHover={props.onHover}
            onReorder={props.onReorder}
            onRemove={props.onRemove}
          />
        ))}
      </ul>
      {props.children}
    </nav>
  )
}

/** Draggable and clickable part palette entry (`studio:palette-item`). */
export function StudioPaletteItem(props: IStudioPaletteItemProps): ReactNode {
  /** Normalized part identifier. */
  const partId = asText(props.partId)
  /** Normalized library namespace. */
  const library = asText(props.library)
  /** Normalized display label. */
  const label = asText(props.label) || partId
  /** Normalized category label. */
  const category = asText(props.category)

  return (
    <button
      type="button"
      draggable
      data-slot="studio-palette-item"
      data-part-id={partId}
      data-library={library}
      data-category={category}
      className={props.className}
      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', ...props.style }}
      onClick={() => {
        void props.onInsert?.({ partId, library, label, category })
      }}
      onDragStart={(event) => {
        event.dataTransfer?.setData('application/x-part-id', partId)
        event.dataTransfer?.setData('text/plain', partId)
        void props.onDragStart?.({ partId, library, label, category })
      }}
      {...pickDomAttrs(props.attrs)}
    >
      <span>{label}</span>
      {library !== '' ? <small>{library}</small> : null}
      {props.children}
    </button>
  )
}

/** Props for one editable row inside `StudioColumnEditor`. */
type IColumnEditorRowProps = {
  /** Column definition at this index. */
  readonly column: IStudioColumnDef
  /** Zero-based row index. */
  readonly index: number
  /** Full current columns array used to produce immutable updates. */
  readonly columns: readonly IStudioColumnDef[]
  /** Available custom cell part ids. */
  readonly availableCells: readonly string[]
  /** Callback emitting updated column list. */
  readonly onChange?: (columns: readonly IStudioColumnDef[]) => void | Promise<void>
}

/** Replaces one column entry at `index` with a patched copy in O(n). */
function replaceColumnAt(
  columns: readonly IStudioColumnDef[],
  index: number,
  patch: Partial<IStudioColumnDef>
): readonly IStudioColumnDef[] {
  return columns.map((col, idx) => (idx === index ? { ...col, ...patch } : col))
}

/** Removes one column entry at `index` in O(n). */
function removeColumnAt(
  columns: readonly IStudioColumnDef[],
  index: number
): readonly IStudioColumnDef[] {
  return columns.filter((_, idx) => idx !== index)
}

/** Individual editable column row extracted to module scope for one-level callbacks. */
function ColumnEditorRow(props: IColumnEditorRowProps): ReactNode {
  return (
    <div data-col-row={props.index} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <input
        type="text"
        aria-label={`Column ${props.index} field`}
        data-col-field={props.index}
        value={props.column.field}
        onChange={(event) => {
          void props.onChange?.(
            replaceColumnAt(props.columns, props.index, { field: event.target.value })
          )
        }}
      />
      <input
        type="text"
        aria-label={`Column ${props.index} header`}
        data-col-header={props.index}
        value={props.column.header}
        onChange={(event) => {
          void props.onChange?.(
            replaceColumnAt(props.columns, props.index, { header: event.target.value })
          )
        }}
      />
      <select
        aria-label={`Column ${props.index} cell`}
        data-col-cell={props.index}
        value={props.column.cell ?? ''}
        onChange={(event) => {
          void props.onChange?.(
            replaceColumnAt(props.columns, props.index, {
              cell: event.target.value || undefined
            })
          )
        }}
      >
        <option value="">default</option>
        {props.availableCells.map((cell) => (
          <option key={cell} value={cell}>
            {cell}
          </option>
        ))}
      </select>
      <button
        type="button"
        data-col-remove={props.index}
        onClick={() => {
          void props.onChange?.(removeColumnAt(props.columns, props.index))
        }}
      >
        Remove
      </button>
    </div>
  )
}

/** Data-table column list and cell-template editor (`studio:column-editor`). */
export function StudioColumnEditor(props: IStudioColumnEditorProps): ReactNode {
  /** Normalized column definitions. */
  const columns = normalizeColumns(props.columns)
  /** Normalized available cell part ids. */
  const availableCells = normalizeStringList(props.availableCells)

  return (
    <section
      aria-label="Column Editor"
      data-slot="studio-column-editor"
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '8px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      {columns.map((column, index) => (
        <ColumnEditorRow
          key={`${column.field}-${index}`}
          column={column}
          index={index}
          columns={columns}
          availableCells={availableCells}
          onChange={props.onChange}
        />
      ))}
      <div>
        <button
          type="button"
          data-action="add-column"
          onClick={() => {
            /** Appended default column descriptor. */
            const nextCol: IStudioColumnDef = {
              field: `column_${columns.length + 1}`,
              header: `Column ${columns.length + 1}`
            }
            void props.onChange?.([...columns, nextCol])
          }}
        >
          Add Column
        </button>
      </div>
      {props.children}
    </section>
  )
}

/** Binding option pair for `StudioInspectorProps`. */
type IBindingOption = {
  /** Composite `<kind>:<id>` option value. */
  readonly value: string
  /** Source kind (`store`, `derive`, `resource`, `message`). */
  readonly kind: string
  /** Source identifier. */
  readonly id: string
}

/** Builds flat binding choices from stores, derives, resources, and messages in O(n). */
function collectBindingOptions(
  stores: readonly string[],
  derives: readonly string[],
  resources: readonly string[],
  messages: readonly string[]
): readonly IBindingOption[] {
  /** Combined binding choices. */
  const out: IBindingOption[] = []
  for (const id of stores) out.push({ value: `store:${id}`, kind: 'store', id })
  for (const id of derives) out.push({ value: `derive:${id}`, kind: 'derive', id })
  for (const id of resources) out.push({ value: `resource:${id}`, kind: 'resource', id })
  for (const id of messages) out.push({ value: `message:${id}`, kind: 'message', id })
  return out
}

/** Collects deduplicated property keys across partMeta and node props in O(n). */
function collectPropKeys(
  metaProps: Readonly<Record<string, unknown>>,
  nodeProps: Readonly<Record<string, unknown>>
): readonly string[] {
  /** Deduplicated ordered key list. */
  const out: string[] = []
  /** Seen key set for O(1) lookup. */
  const seen = new Set<string>()
  for (const key of Object.keys(metaProps)) {
    if (!seen.has(key)) {
      seen.add(key)
      out.push(key)
    }
  }
  for (const key of Object.keys(nodeProps)) {
    if (!seen.has(key)) {
      seen.add(key)
      out.push(key)
    }
  }
  return out
}

/** Collects deduplicated event names across partMeta and node `on` map in O(n). */
function collectEventNames(
  metaEvents: readonly string[],
  nodeOn: Readonly<Record<string, unknown>>
): readonly string[] {
  /** Deduplicated ordered event list. */
  const out: string[] = []
  /** Seen event set for O(1) lookup. */
  const seen = new Set<string>()
  for (const name of metaEvents) {
    if (!seen.has(name)) {
      seen.add(name)
      out.push(name)
    }
  }
  for (const name of Object.keys(nodeOn)) {
    if (!seen.has(name)) {
      seen.add(name)
      out.push(name)
    }
  }
  return out
}

/** Props for one property editor row inside `StudioInspectorProps`. */
type IInspectorPropRowProps = {
  /** Inspected node id. */
  readonly nodeId: string
  /** Property name. */
  readonly propName: string
  /** Current literal value string. */
  readonly value: string
  /** Available reactive binding options. */
  readonly bindingOptions: readonly IBindingOption[]
  /** Callback fired on literal edit. */
  readonly onUpdateProp?: (detail: IStudioUpdatePropEvent) => void | Promise<void>
  /** Callback fired on binding choice change. */
  readonly onBindProp?: (detail: IStudioBindPropEvent) => void | Promise<void>
}

/** Property editor row extracted to module scope for one-level callbacks. */
function InspectorPropRow(props: IInspectorPropRowProps): ReactNode {
  return (
    <div
      data-inspector-prop-row={props.propName}
      style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
    >
      <label htmlFor={`prop-${props.nodeId}-${props.propName}`}>{props.propName}</label>
      <input
        id={`prop-${props.nodeId}-${props.propName}`}
        type="text"
        data-inspector-prop={props.propName}
        value={props.value}
        onChange={(event) => {
          void props.onUpdateProp?.({
            nodeId: props.nodeId,
            prop: props.propName,
            value: event.target.value
          })
        }}
      />
      <select
        aria-label={`Bind ${props.propName}`}
        data-inspector-bind={props.propName}
        defaultValue=""
        onChange={(event) => {
          /** Composite `<kind>:<id>` value selected by user. */
          const raw = event.target.value
          /** Index separating kind and id. */
          const colon = raw.indexOf(':')
          if (colon <= 0) return
          void props.onBindProp?.({
            nodeId: props.nodeId,
            prop: props.propName,
            sourceKind: raw.slice(0, colon),
            sourceId: raw.slice(colon + 1)
          })
        }}
      >
        <option value="">Bind...</option>
        {props.bindingOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.value}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Props for one event editor row inside `StudioInspectorProps`. */
type IInspectorEventRowProps = {
  /** Inspected node id. */
  readonly nodeId: string
  /** Event name. */
  readonly eventName: string
  /** Current action/effect text. */
  readonly actionText: string
  /** Callback fired on event action change. */
  readonly onUpdateEvent?: (detail: IStudioUpdateEventPayload) => void | Promise<void>
}

/** Event binding editor row extracted to module scope for one-level callbacks. */
function InspectorEventRow(props: IInspectorEventRowProps): ReactNode {
  return (
    <div
      data-inspector-event-row={props.eventName}
      style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
    >
      <label htmlFor={`evt-${props.nodeId}-${props.eventName}`}>on:{props.eventName}</label>
      <input
        id={`evt-${props.nodeId}-${props.eventName}`}
        type="text"
        data-inspector-event={props.eventName}
        value={props.actionText}
        onChange={(event) => {
          void props.onUpdateEvent?.({
            nodeId: props.nodeId,
            event: props.eventName,
            action: event.target.value
          })
        }}
      />
    </div>
  )
}

/** Property, reactive-binding, and event inspector panel (`studio:inspector-props`). */
export function StudioInspectorProps(props: IStudioInspectorProps): ReactNode {
  /** Selected node record. */
  const node = asRecord(props.node)
  /** Part metadata descriptor record. */
  const partMeta = asRecord(props.partMeta)
  /** Selected node identifier. */
  const nodeId = asText(node.id)
  /** Selected node's current props map. */
  const nodeProps = asRecord(node.props)
  /** Selected node's current event map. */
  const nodeOn = asRecord(node.on)
  /** Declared prop schema map from partMeta. */
  const metaProps = asRecord(partMeta.props)
  /** Declared event names from partMeta. */
  const metaEvents = normalizeStringList(partMeta.events)
  /** Deduplicated prop keys to edit. */
  const propKeys = collectPropKeys(metaProps, nodeProps)
  /** Deduplicated event names to edit. */
  const eventNames = collectEventNames(metaEvents, nodeOn)
  /** Available reactive binding targets. */
  const bindingOptions = collectBindingOptions(
    normalizeStringList(props.stores),
    normalizeStringList(props.derives),
    normalizeStringList(props.resources),
    normalizeStringList(props.messages)
  )

  return (
    <section
      aria-label="Inspector Properties"
      data-slot="studio-inspector-props"
      data-node-id={nodeId}
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '10px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <header>
        <strong>{nodeId || 'No node selected'}</strong>
        {asText(node.part) !== '' ? <span> · {asText(node.part)}</span> : null}
      </header>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {propKeys.map((propName) => (
          <InspectorPropRow
            key={propName}
            nodeId={nodeId}
            propName={propName}
            value={asText(nodeProps[propName])}
            bindingOptions={bindingOptions}
            onUpdateProp={props.onUpdateProp}
            onBindProp={props.onBindProp}
          />
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {eventNames.map((eventName) => (
          <InspectorEventRow
            key={eventName}
            nodeId={nodeId}
            eventName={eventName}
            actionText={asText(nodeOn[eventName])}
            onUpdateEvent={props.onUpdateEvent}
          />
        ))}
      </div>
      {props.children}
    </section>
  )
}

/** Props for one editable store field row inside `StudioStoreCard`. */
type IStoreFieldRowProps = {
  /** Owning store identifier. */
  readonly storeId: string
  /** Field key. */
  readonly field: string
  /** Current live field value string. */
  readonly value: string
  /** Callback fired on field edits. */
  readonly onPatchField?: (detail: IStudioPatchFieldEvent) => void | Promise<void>
}

/** Store field editor row extracted to module scope for one-level callbacks. */
function StoreFieldRow(props: IStoreFieldRowProps): ReactNode {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <span>{props.field}</span>
      <input
        type="text"
        aria-label={`${props.storeId}.${props.field}`}
        data-store-field={props.field}
        value={props.value}
        onChange={(event) => {
          void props.onPatchField?.({
            storeId: props.storeId,
            field: props.field,
            value: event.target.value
          })
        }}
      />
    </label>
  )
}

/** Live reactive store inspector and patch card (`studio:store-card`). */
export function StudioStoreCard(props: IStudioStoreCardProps): ReactNode {
  /** Store identifier string. */
  const storeId = asText(props.storeId)
  /** Declared schema fields map. */
  const fieldsMap = asRecord(props.fields)
  /** Live runtime state values map. */
  const liveState = asRecord(props.liveState)
  /** Deduplicated ordered field keys. */
  const fieldKeys = collectPropKeys(fieldsMap, liveState)

  return (
    <section
      aria-label="Store Card"
      data-slot="studio-store-card"
      data-store-id={storeId}
      className={props.className}
      style={{ display: 'flex', flexDirection: 'column', gap: '8px', ...props.style }}
      {...pickDomAttrs(props.attrs)}
    >
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <strong>{storeId}</strong>
        <button
          type="button"
          data-action="reset-store"
          onClick={() => {
            void props.onReset?.({ storeId })
          }}
        >
          Reset
        </button>
      </header>
      {fieldKeys.map((field) => (
        <StoreFieldRow
          key={field}
          storeId={storeId}
          field={field}
          value={asText(liveState[field])}
          onPatchField={props.onPatchField}
        />
      ))}
      {props.children}
    </section>
  )
}

/** Resource transport inspection row (`studio:source-row`). */
export function StudioSourceRow(props: IStudioSourceRowProps): ReactNode {
  /** Resource identifier. */
  const resourceId = asText(props.resourceId)
  /** Resource protocol (`fetch`, `xhr`, `ws`, `sse`). */
  const protocol = asText(props.protocol) || 'fetch'
  /** Resource endpoint URL. */
  const endpoint = asText(props.endpoint)
  /** Current status label. */
  const status = asText(props.status) || 'idle'

  return (
    <div
      role="row"
      data-slot="studio-source-row"
      data-resource-id={resourceId}
      data-protocol={protocol}
      data-status={status}
      className={props.className}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        ...props.style
      }}
      {...pickDomAttrs(props.attrs)}
    >
      <div>
        <strong>{resourceId}</strong>
        <span> [{protocol}] </span>
        <code>{endpoint}</code>
        <span> ({status})</span>
      </div>
      <div style={{ display: 'flex', gap: '6px' }}>
        <button
          type="button"
          data-action="refetch-source"
          onClick={() => {
            void props.onRefetch?.({ resourceId, protocol, endpoint })
          }}
        >
          Refetch
        </button>
        <button
          type="button"
          data-action="inspect-source"
          onClick={() => {
            void props.onInspect?.({ resourceId, protocol, endpoint })
          }}
        >
          Inspect
        </button>
      </div>
      {props.children}
    </div>
  )
}

/** Derived value inspection row (`studio:derive-row`). */
export function StudioDeriveRow(props: IStudioDeriveRowProps): ReactNode {
  /** Derive identifier. */
  const deriveId = asText(props.deriveId)
  /** Dependency store ids. */
  const deps = normalizeStringList(props.deps)
  /** Serialized preview value text. */
  const previewText = formatPreviewValue(props.previewValue)

  return (
    <div
      role="row"
      data-slot="studio-derive-row"
      data-derive-id={deriveId}
      className={props.className}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        ...props.style
      }}
      {...pickDomAttrs(props.attrs)}
    >
      <div>
        <strong>{deriveId}</strong>
        {deps.length > 0 ? <span> ← {deps.join(', ')}</span> : null}
        <span> = </span>
        <code data-role="derive-preview">{previewText}</code>
      </div>
      <button
        type="button"
        data-action="inspect-derive"
        onClick={() => {
          void props.onInspect?.({ deriveId, deps, previewValue: props.previewValue })
        }}
      >
        Inspect
      </button>
      {props.children}
    </div>
  )
}

/** Internal state shape tracked by `useStudioLiveTick`. */
type ILiveTickState = {
  /** Current tick count. */
  readonly tick: number
  /** Timestamp of latest tick. */
  readonly timestamp: number
}

/** Pure state updater incrementing tick count and refreshing epoch timestamp. */
function advanceLiveTick(prev: ILiveTickState): ILiveTickState {
  return { tick: prev.tick + 1, timestamp: Date.now() }
}

/** Starts a periodic interval advancing live tick state and returns its cleanup disposer. */
function startLiveTickTimer(
  intervalMs: number,
  running: boolean,
  setState: Dispatch<SetStateAction<ILiveTickState>>
): (() => void) | undefined {
  if (!running) return undefined
  /** Periodic timer handle cleared on unmount or pause. */
  const timer = setInterval(setState, intervalMs, advanceLiveTick)
  return () => clearInterval(timer)
}

/**
 * Reactive studio heartbeat hook (`studio:live-tick`). Increments `tick` and updates `timestamp` on
 * a configurable interval while not paused, cleaning up automatically on unmount.
 */
export function useStudioLiveTick(options?: IStudioLiveTickOptions): IStudioLiveTickSnapshot {
  /** Interval period clamped to at least 10ms when enabled. */
  const intervalMs =
    typeof options?.intervalMs === 'number' &&
    Number.isFinite(options.intervalMs) &&
    options.intervalMs > 0
      ? Math.max(10, Math.floor(options.intervalMs))
      : 1000
  /** Whether interval updates are currently active. */
  const running = options?.paused !== true
  /** Reactive tick counter and timestamp state. */
  const [state, setState] = useState<ILiveTickState>({
    tick: 0,
    timestamp: Date.now()
  })

  useEffect(() => startLiveTickTimer(intervalMs, running, setState), [intervalMs, running])

  return {
    tick: state.tick,
    timestamp: state.timestamp,
    running
  }
}
