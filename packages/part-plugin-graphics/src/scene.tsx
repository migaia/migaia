/** Declarative 2D SVG scene renderer (`ScenePreview`) for `graphics:scene`. */
import type { ReactNode } from 'react'

/** One declarative shape node in a scene document. */
export type ISceneShape = {
  readonly id: string
  readonly kind: 'rect' | 'circle' | 'line' | 'text'
  readonly x?: number
  readonly y?: number
  readonly width?: number
  readonly height?: number
  readonly r?: number
  readonly x2?: number
  readonly y2?: number
  readonly fill?: string
  readonly stroke?: string
  readonly text?: string
}

/** Declarative scene document rendered by `ScenePreview`. */
export type ISceneDocument = {
  readonly viewBox?: string
  readonly shapes?: readonly ISceneShape[]
}

/** Props for `ScenePreview`. */
export type IScenePreviewProps = {
  readonly document?: ISceneDocument
  readonly width?: number
  readonly height?: number
  readonly onSelect?: (shapeId: string) => void
  readonly onHover?: (shapeId: string) => void
}

/** Renders a declarative vector scene document with click/hover hit callbacks. */
export function ScenePreview({
  document,
  width = 480,
  height = 240,
  onSelect,
  onHover
}: IScenePreviewProps): ReactNode {
  /** Shapes declared in `document`. */
  const shapes = document?.shapes ?? []
  return (
    <svg
      width={width}
      height={height}
      viewBox={document?.viewBox ?? `0 0 ${width} ${height}`}
      style={{ display: 'block', maxWidth: '100%' }}
    >
      {shapes.map((shape) => {
        if (shape.kind === 'circle') {
          return (
            <circle
              key={shape.id}
              cx={shape.x ?? 0}
              cy={shape.y ?? 0}
              r={shape.r ?? 16}
              fill={shape.fill ?? '#2563eb'}
              stroke={shape.stroke}
              onClick={() => onSelect?.(shape.id)}
              onMouseEnter={() => onHover?.(shape.id)}
            />
          )
        }
        if (shape.kind === 'line') {
          return (
            <line
              key={shape.id}
              x1={shape.x ?? 0}
              y1={shape.y ?? 0}
              x2={shape.x2 ?? 100}
              y2={shape.y2 ?? 0}
              stroke={shape.stroke ?? '#0f172a'}
              onClick={() => onSelect?.(shape.id)}
              onMouseEnter={() => onHover?.(shape.id)}
            />
          )
        }
        if (shape.kind === 'text') {
          return (
            <text
              key={shape.id}
              x={shape.x ?? 0}
              y={shape.y ?? 16}
              fill={shape.fill ?? '#0f172a'}
              onClick={() => onSelect?.(shape.id)}
              onMouseEnter={() => onHover?.(shape.id)}
            >
              {shape.text ?? ''}
            </text>
          )
        }
        return (
          <rect
            key={shape.id}
            x={shape.x ?? 0}
            y={shape.y ?? 0}
            width={shape.width ?? 40}
            height={shape.height ?? 40}
            fill={shape.fill ?? '#2563eb'}
            stroke={shape.stroke}
            onClick={() => onSelect?.(shape.id)}
            onMouseEnter={() => onHover?.(shape.id)}
          />
        )
      })}
    </svg>
  )
}
