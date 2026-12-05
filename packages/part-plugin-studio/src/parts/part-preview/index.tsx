/**
 * Shared real component preview (`StudioPartPreview`): shows a hovered or inspected part through
 * the project's own preview runtime (`/__preview/?part-preview=<id>`), which inherits the project's
 * real theme, stores and providers. Without a preview URL it shows a plain empty note. Zero
 * stand-in pictures.
 */
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Props accepted by `StudioPartPreview`. */
export type IStudioPartPreviewProps = {
  readonly partId: string
  readonly locale?: 'en' | 'zh'
  readonly previewUrl?: string
  readonly width?: number
  readonly height?: number
} & IRootProps

export default definePart({
  escape: {
    reason:
      'shows the part through the project preview runtime in an iframe, which nodes cannot host',
    kind: 'native-render'
  },
  examples: [
    {
      partId: 'shadcn:button',
      previewUrl: '/__preview/?part-preview=shadcn%3Abutton',
      locale: 'en',
      width: 280,
      height: 160
    }
  ],
  library: 'studio',
  component: 'StudioPartPreview',
  props: {
    partId: 'string',
    locale: 'string',
    previewUrl: 'string',
    width: 'number',
    height: 'number'
  }
})

/** Renders a live scaled preview of `partId` through the project's real preview runtime. */
export function StudioPartPreview(props: IStudioPartPreviewProps) {
  /** Frame width in pixels. */
  const width = props.width ?? 280
  /** Frame height in pixels. */
  const height = props.height ?? 160
  if (props.previewUrl) {
    return (
      <div
        data-testid="part-preview-frame"
        data-preview-part={props.partId}
        style={{ width, height }}
        className="relative flex max-w-full items-center justify-center overflow-hidden rounded-md border border-border bg-background text-foreground"
      >
        <iframe
          data-testid="part-preview-iframe"
          src={props.previewUrl}
          title={props.partId}
          className="pointer-events-none h-full w-full border-0 bg-background"
        />
      </div>
    )
  }
  return (
    <div
      data-testid="part-preview-empty"
      style={{ width, height }}
      className="flex max-w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/30 text-xs text-muted-foreground"
    >
      {studioMessages[normalizeUiLocale(props.locale)].previewEmpty}
    </div>
  )
}
