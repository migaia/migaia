/** Reusable iframe preview canvas part (`studio:canvas`) for Tianshu Studio editors. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Viewport preset widths mapped from viewport names. */
const VIEWPORT_WIDTHS: Readonly<Record<string, string>> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '390px'
}

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = IRootProps & {
  /** Preview URL rendered inside the isolated iframe. */
  readonly targetUrl?: string
  /** Currently selected node identifier. */
  readonly selectedNodeId?: string
  /** Currently hovered node identifier. */
  readonly hoveredNodeId?: string
  /** Viewport preset (`desktop` | `tablet` | `mobile`). */
  readonly viewport?: string
  /** Callback fired when the iframe finishes loading. */
  readonly onReady?: (detail: { readonly targetUrl: string }) => void
}

/** Renders a sandboxed Studio preview iframe sized to the selected viewport preset. */
export function StudioCanvas({
  targetUrl = '/',
  selectedNodeId,
  hoveredNodeId,
  viewport = 'desktop',
  onReady,
  className,
  style,
  ...root
}: IStudioCanvasProps): ReactElement {
  /** Resolved CSS width for the active viewport preset. */
  const width = VIEWPORT_WIDTHS[viewport] ?? '100%'
  return (
    <div
      {...root}
      className={className}
      data-selected-node={selectedNodeId ?? ''}
      data-hovered-node={hoveredNodeId ?? ''}
      style={{
        display: 'flex',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        ...style
      }}
    >
      <iframe
        title="Studio Preview"
        src={targetUrl}
        style={{ width, height: '100%', border: '1px solid #e2e8f0', borderRadius: 8 }}
        onLoad={() => onReady?.({ targetUrl })}
      />
    </div>
  )
}

export default definePart({
  component: 'StudioCanvas',
  props: {
    targetUrl: 'string',
    selectedNodeId: 'string',
    hoveredNodeId: 'string',
    viewport: { type: 'string', options: ['desktop', 'tablet', 'mobile'] }
  },
  events: ['ready']
})
