/**
 * Graphics 2D canvas scene part (`graphics:scene`, `scene@1`) driven by the shared
 * `FrameScheduler`. Exposes `data-scene-frame` for browser verification and optional shape click
 * hit-testing.
 */
import { useEffect, useRef, type MouseEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  mountSceneController,
  type ISceneDocument,
  type SceneCanvasController
} from '../../engines/scene/controller.ts'

/** Props accepted by `GraphicsScene`. */
type IGraphicsSceneProps = {
  readonly document?: ISceneDocument
  readonly speed?: number
  readonly width?: number
  readonly height?: number
  readonly animate?: boolean
  readonly testId?: string
  readonly onSelect?: (shapeId: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'renders a declarative scene document on a canvas', kind: 'native-render' },
  examples: [
    { testId: 'graphics-scene', speed: 0.3, width: 320, height: 200, animate: false },
    {
      document: {
        background: 'transparent',
        shapes: [{ id: 'dot', kind: 'circle', x: 60, y: 60, r: 24, fill: 'var(--accent)' }]
      }
    }
  ],
  library: 'graphics',
  component: 'GraphicsScene',
  editor: {
    title: { zh: '几何场景', en: 'Geometric Scene' },
    description: {
      zh: '轻量级交互式几何动画画布场景',
      en: 'Lightweight interactive geometric canvas scene'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    document: 'object',
    speed: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  },
  events: ['select']
})

/** Resolves a canvas click into a declarative shape id and invokes `onSelect` when hit. */
function handleSceneClick(
  event: MouseEvent<HTMLCanvasElement>,
  controller: SceneCanvasController | null,
  onSelect?: (shapeId: string) => void
): void {
  if (!controller || !onSelect) return
  /** Canvas bounding client rect for CSS-pixel hit-testing. */
  const rect = event.currentTarget.getBoundingClientRect()
  /** Hit shape id under the click point, if any. */
  const hit = controller.hitTest(event.clientX - rect.left, event.clientY - rect.top)
  if (hit !== undefined) onSelect(hit)
}

/** 2D canvas scene component (`scene@1`) driven by the shared `FrameScheduler`. */
export function GraphicsScene(props: IGraphicsSceneProps) {
  /** Wrapper element ref receiving `data-scene-frame`. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target 2D canvas element ref. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active `SceneCanvasController` ref for live updates and hit-testing. */
  const controllerRef = useRef<SceneCanvasController | null>(null)
  /** Effective numeric speed multiplier. */
  const speed = typeof props.speed === 'number' && Number.isFinite(props.speed) ? props.speed : 1
  /** Effective height in CSS pixels. */
  const height = props.height ?? 240
  /** Whether continuous shared-scheduler animation is enabled. */
  const animate = props.animate ?? true
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountSceneController(
        hostRef.current,
        canvasRef.current,
        { document: props.document, speed, width: props.width, height, animate },
        controllerRef
      ),
    [props.width, height, animate]
  )

  useEffect(() => {
    controllerRef.current?.updateParams({
      document: props.document,
      speed,
      width: props.width,
      height,
      animate
    })
  }, [props.document, speed, props.width, height, animate])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part="scene@1"
      data-scene-frame="0"
      className={props.className}
      style={{
        position: 'relative',
        width: props.width ?? '100%',
        height,
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas
        ref={canvasRef}
        onClick={(e) => handleSceneClick(e, controllerRef.current, props.onSelect)}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  )
}
