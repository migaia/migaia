/**
 * Studio preview frame (`studio:canvas`): the preview iframe, the measured hover, selection and
 * drop marks over it, the dot grid, and the pointer layer with the node context menu. The rulers,
 * device frame, selection toolbar and breadcrumbs around it are composed by the editor page.
 */
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { onPreviewFrameLoad, useCanvasBridge } from '../../studio-helpers/canvas-bridge.ts'
import { CanvasDropLayer } from '../../studio-helpers/canvas-drop-layer.tsx'
import { isNestedPreview, isSelfDocumentUrl } from '../../studio-helpers/canvas-frame.ts'
import { CanvasHighlights } from '../../studio-helpers/canvas-highlights.tsx'
import {
  CanvasDotGrid,
  NestedPreviewNotice,
  PreviewPlaceholder
} from '../../studio-helpers/canvas-placeholders.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { buildPartLookup } from '../../studio-helpers/tree.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext } from '../../studio-helpers/types.ts'
import type { IStructureAction } from '../../studio-helpers/types-ext.ts'

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = {
  readonly src?: string
  readonly frameKey?: number
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly multiSelectMode?: boolean
  readonly previewState?: string
  readonly writePhase?: string
  readonly waitingLabel?: string
  readonly overlay?: ICanvasOverlayApi
  /** Overlay node previewed open in the frame; empty when none is. */
  readonly overlayPreview?: string
  readonly onStructureAction?: (action: IStructureAction) => void
  readonly onRemoveNode?: () => void
  /** Reports the open overlay preview ended (closed in the frame, or another node selected). */
  readonly onOverlayClosed?: () => void
} & ICanvasOverlayContext &
  IRootProps

export default definePart({
  examples: [{ src: 'canvas', overlayPreview: '' }],
  library: 'studio',
  component: 'StudioCanvas',
  props: {
    src: 'string',
    frameKey: 'number',
    selectMode: 'boolean',
    showGrid: 'boolean',
    locale: 'string',
    readOnly: 'boolean',
    multiSelectMode: 'boolean',
    previewState: 'string',
    writePhase: 'string',
    waitingLabel: 'string',
    dragPart: 'string',
    selected: 'string',
    hovered: 'string',
    page: 'object',
    units: 'array',
    overlay: 'object',
    overlayPreview: 'string'
  },
  events: [
    'select',
    'hover',
    'dropPart',
    'moveFree',
    'paint',
    'structureAction',
    'removeNode',
    'overlayClosed'
  ],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    moveFree: 'studio-action',
    paint: 'studio-action',
    structureAction: 'studio-action',
    removeNode: 'studio-action',
    overlayClosed: 'studio-action'
  }
})

/** Preview frame with its measured marks, dot grid and pointer layer. */
export function StudioCanvas(props: IStudioCanvasProps) {
  useCanvasBridge(props)
  /** UI language of the frame's labels. */
  const locale = normalizeUiLocale(props.locale)
  /** Labels in that language. */
  const msg = studioMessages[locale]
  /** Shared class of the frame body. */
  const bodyClass = 'relative flex min-h-0 flex-1 overflow-hidden'
  if (isNestedPreview()) {
    return (
      <div {...(props.attrs as object)} style={props.style} className={bodyClass}>
        <NestedPreviewNotice title={msg.nestedPreviewTitle} note={msg.nestedPreviewNote} />
      </div>
    )
  }
  return (
    <div {...(props.attrs as object)} style={props.style} className={bodyClass}>
      {isSelfDocumentUrl(props.src) ? (
        <PreviewPlaceholder label={props.waitingLabel ?? ''} />
      ) : (
        <iframe
          key={`${props.src}-${props.frameKey ?? 0}`}
          ref={props.overlay?.iframeRef}
          src={props.src}
          data-testid="live-preview-iframe"
          title={msg.livePreviewTitle}
          onLoad={() => onPreviewFrameLoad(props)}
          className="h-full w-full border-0 bg-background"
        />
      )}
      {props.showGrid ? <CanvasDotGrid /> : null}
      <CanvasHighlights
        overlay={props.overlay}
        rootId={props.page?.root.id}
        lookup={buildPartLookup(props.units ?? [])}
        locale={locale}
      />
      <CanvasDropLayer
        overlay={props.overlay}
        page={props.page}
        selected={props.selected}
        readOnly={Boolean(props.readOnly)}
        multiSelectMode={props.multiSelectMode}
        locale={locale}
        active={Boolean(props.selectMode || props.dragPart)}
        onSelect={props.onSelect}
        onStructureAction={props.onStructureAction}
        onRemoveNode={props.onRemoveNode}
      />
    </div>
  )
}
