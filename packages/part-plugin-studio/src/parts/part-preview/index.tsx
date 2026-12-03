/**
 * Shared real component preview (`StudioPartPreview`): renders hovered or inspected parts through
 * the project's own preview runtime (`/__preview/?part-preview=<id>`, inheriting the project's real
 * theme, stores, and providers) or an explicitly provided component inside a React ErrorBoundary.
 * Zero stand-in pictures, zero hard-coded HTML error templates.
 */
import { Component, type ComponentType, type ReactNode } from 'react'
import {
  definePart,
  normalizeUiLocale,
  resolveLocalizedExampleProps,
  type IRootProps
} from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Generic previewable React component type. */
export type IPreviewPartComponent = ComponentType<Record<string, unknown>>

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

/** Isolates throwing example renders inside the preview frame. */
class PartPreviewErrorBoundary extends Component<
  { readonly resetKey: string; readonly errorLabel: string; readonly children: ReactNode },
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
          <span className="font-medium">{this.props.errorLabel}</span>
        </div>
      )
    }
    return this.props.children
  }
}

/** Renders a live scaled preview of `partId` via the project's real preview runtime or `component`. */
export function StudioPartPreview(props: IStudioPartPreviewProps) {
  /** Active studio locale tag. */
  const locale = normalizeUiLocale(props.locale)
  /** Active localized studio message catalog. */
  const msg = studioMessages[locale]
  /** Frame width in pixels. */
  const width = props.width ?? 280
  /** Frame height in pixels. */
  const height = props.height ?? 160
  /** Optional direct React component override for inline previewing. */
  const Comp = props.component

  if (Comp) {
    /** Localized example props passed to the previewed component. */
    const rawProps: Record<string, unknown> = resolveLocalizedExampleProps(props.example, locale)
    if (props.isContainer && rawProps.children === undefined) {
      rawProps.children = (
        <div className="rounded border border-dashed border-border/80 px-3 py-2 text-xs text-muted-foreground">
          {msg.previewSample}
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
        <PartPreviewErrorBoundary resetKey={props.partId} errorLabel={msg.previewError}>
          <div className="pointer-events-none flex max-h-full w-full items-center justify-center overflow-hidden">
            <Comp {...rawProps} />
          </div>
        </PartPreviewErrorBoundary>
      </div>
    )
  }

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
      {msg.previewEmpty}
    </div>
  )
}
