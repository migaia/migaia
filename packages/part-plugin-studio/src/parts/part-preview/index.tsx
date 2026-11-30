/**
 * Shared real component preview (`StudioPartPreview`): renders the actual runtime part component
 * with `editor.examples[0]` props in the active dark/light theme, scaled cleanly inside a `280×160`
 * frame and wrapped in a React ErrorBoundary so throwing parts display an error state without
 * crashing the host editor or console.
 */
import { Component, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { resolveStudioPreviewPart, type IPreviewPartComponent } from './registry.ts'

/** Props accepted by `StudioPartPreview`. */
export type IStudioPartPreviewProps = {
  readonly partId: string
  readonly example?: Readonly<Record<string, unknown>>
  readonly isContainer?: boolean
  readonly locale?: 'en' | 'zh'
  readonly component?: IPreviewPartComponent
  readonly previewUrl?: string
  readonly width?: number
  readonly height?: number
} & IRootProps

export default definePart({
  examples: [{ partId: 'shadcn:button', example: { label: 'Preview' } }],
  library: 'studio',
  component: 'StudioPartPreview',
  props: {
    partId: 'string',
    example: 'object',
    isContainer: 'boolean',
    locale: 'string',
    previewUrl: 'string',
    width: 'number',
    height: 'number'
  }
})

/** ErrorBoundary state for isolating preview render exceptions. */
type IBoundaryState = {
  readonly errorMessage: string | null
}

/** Isolates throwing example renders (such as `crash-box`) inside the preview frame. */
class PartPreviewErrorBoundary extends Component<
  { readonly resetKey: string; readonly isZh: boolean; readonly children: ReactNode },
  IBoundaryState
> {
  /** Initial healthy boundary state. */
  override state: IBoundaryState = { errorMessage: null }

  /** Captures render exceptions into local boundary state. */
  static getDerivedStateFromError(error: unknown): IBoundaryState {
    return { errorMessage: error instanceof Error ? error.message : String(error) }
  }

  /** Resets captured error state when switching to a different part preview. */
  override componentDidUpdate(prevProps: { readonly resetKey: string }): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.errorMessage !== null) {
      this.setState({ errorMessage: null })
    }
  }

  /** Renders children normally or a contained error notice on failure. */
  override render(): ReactNode {
    if (this.state.errorMessage !== null) {
      return (
        <div
          data-testid="part-preview-error"
          className="flex h-full w-full flex-col items-center justify-center gap-1 rounded border border-destructive/40 bg-destructive/10 p-3 text-center text-[11px] text-destructive"
        >
          <span className="font-medium">
            {this.props.isZh ? '组件预览触发异常' : 'Preview rendered error state'}
          </span>
        </div>
      )
    }
    return this.props.children
  }
}

/** Renders a live scaled preview of `partId` using its actual component and `example` props. */
export function StudioPartPreview(props: IStudioPartPreviewProps) {
  const isZh = props.locale === 'zh'
  const width = props.width ?? 280
  const height = props.height ?? 160
  const Comp = props.component ?? resolveStudioPreviewPart(props.partId)

  if (!Comp && props.previewUrl) {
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

  if (!Comp) {
    return (
      <div
        data-testid="part-preview-empty"
        style={{ width, height }}
        className="flex max-w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/30 text-xs text-muted-foreground"
      >
        {isZh ? '暂无预览' : 'No preview'}
      </div>
    )
  }

  const rawProps: Record<string, unknown> = { ...props.example }
  if (props.isContainer && rawProps.children === undefined) {
    rawProps.children = (
      <div className="rounded border border-dashed border-border/80 px-3 py-2 text-xs text-muted-foreground">
        {isZh ? '示例内容' : 'Sample content'}
      </div>
    )
  }

  return (
    <div
      data-testid="part-preview-frame"
      data-preview-part={props.partId}
      style={{ width, height }}
      className="relative flex max-w-full items-center justify-center overflow-hidden rounded-md border border-border bg-background p-3 text-foreground"
    >
      <PartPreviewErrorBoundary resetKey={props.partId} isZh={isZh}>
        <div className="pointer-events-none flex max-h-full w-full items-center justify-center overflow-hidden">
          <Comp {...rawProps} />
        </div>
      </PartPreviewErrorBoundary>
    </div>
  )
}
