/**
 * Studio preview frame (`studio:canvas`): the preview iframe, the measured hover, selection and
 * drop marks over it, and the pointer layer that selects, hovers, drops and paints. The rulers,
 * device frame, dot grid, selection toolbar, breadcrumbs and the right-click structure menu around
 * it are composed by the editor page.
 */
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { onPreviewFrameLoad, useCanvasBridge } from '../../studio-helpers/canvas-bridge.ts'
import { CanvasDropLayer } from '../../studio-helpers/canvas-drop-layer.tsx'
import { previewFrameMode, PreviewFrameMode } from '../../studio-helpers/canvas-frame.ts'
import { CanvasHighlights } from '../../studio-helpers/canvas-highlights.tsx'
import {
  NestedPreviewNotice,
  PreviewPlaceholder
} from '../../studio-helpers/canvas-placeholders.tsx'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { buildPartLookup } from '../../studio-helpers/tree.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = {
  readonly src?: string
  readonly frameKey?: number
  readonly selectMode?: boolean
  readonly locale?: 'en' | 'zh'
  readonly previewState?: string
  readonly writePhase?: string
  readonly waitingLabel?: string
  readonly overlay?: ICanvasOverlayApi
  /** Overlay node previewed open in the frame; empty when none is. */
  readonly overlayPreview?: string
  /** Reports the open overlay preview ended (closed in the frame, or another node selected). */
  readonly onOverlayClosed?: () => void
} & ICanvasOverlayContext &
  IRootProps

/** Shared class of the frame body. */
const BODY_CLASS = 'relative flex min-h-0 flex-1 overflow-hidden'

export default definePart({
  escape: {
    reason:
      'hosts the live preview iframe, measures its nodes to draw the marks over it, and turns pointer input on the frame into node hits',
    kind: 'native-render'
  },
  examples: [
    {
      src: '',
      frameKey: 0,
      selectMode: true,
      locale: 'en',
      previewState: '',
      writePhase: 'idle',
      waitingLabel: 'Waiting for the preview',
      dragPart: '',
      selected: 'root',
      hovered: '',
      page: { id: 'home', root: { id: 'root', part: 'shadcn:stack' } },
      units: [],
      overlay: null,
      overlayPreview: ''
    }
  ],
  library: 'studio',
  component: 'StudioCanvas',
  props: {
    src: 'string',
    frameKey: 'number',
    selectMode: 'boolean',
    locale: 'string',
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
  events: ['select', 'hover', 'dropPart', 'moveFree', 'paint', 'overlayClosed'],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    moveFree: 'studio-action',
    paint: 'studio-action',
    overlayClosed: 'studio-action'
  }
})

/** Preview frame with its measured marks and pointer layer. */
export function StudioCanvas(props: IStudioCanvasProps) {
  useCanvasBridge(props)
  /** UI language of the frame's labels. */
  const locale = normalizeUiLocale(props.locale)
  /** Labels in that language. */
  const msg = studioMessages[locale]
  /** What the frame shows in this window. */
  const mode = previewFrameMode(props.src)
  if (mode === PreviewFrameMode.nested) {
    return (
      <div {...(props.attrs as object)} style={props.style} className={BODY_CLASS}>
        <NestedPreviewNotice title={msg.nestedPreviewTitle} note={msg.nestedPreviewNote} />
      </div>
    )
  }
  return (
    <div {...(props.attrs as object)} style={props.style} className={BODY_CLASS}>
      {mode === PreviewFrameMode.waiting ? (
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
      <CanvasHighlights
        overlay={props.overlay}
        lookup={buildPartLookup(props.units ?? [])}
        locale={locale}
      />
      <CanvasDropLayer
        overlay={props.overlay}
        active={Boolean(props.selectMode || props.dragPart)}
        onSelect={props.onSelect}
      />
    </div>
  )
}
