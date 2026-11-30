/**
 * Shared React canvas host (`MaterialSurface`) backing all 9 fine-grained token-bound GPU shader
 * material parts in `@migaia/part-plugin-graphics`.
 */
import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react'
import {
  mountMaterialController,
  type IMaterialSpec,
  type MaterialCanvasController
} from './material-runtime.ts'

/** Common root props accepted by every `graphics:*` shader material part. */
export type IMaterialCommonProps = {
  readonly width?: number
  readonly height?: number
  readonly animate?: boolean
  readonly testId?: string
  readonly className?: string
  readonly style?: CSSProperties
  readonly attrs?: Readonly<Record<string, unknown>>
}

/** Props passed to `MaterialSurface`. */
type IMaterialSurfaceProps = {
  readonly spec: IMaterialSpec
  readonly params: Readonly<Record<string, unknown>>
  readonly width?: number
  readonly height?: number
  readonly testId?: string
  readonly className?: string
  readonly style?: CSSProperties
  readonly attrs?: Readonly<Record<string, unknown>>
}

/** Mounts a WebGL2/Canvas2D shader material canvas driven by the shared `FrameScheduler`. */
export function MaterialSurface(props: IMaterialSurfaceProps): ReactElement {
  /** Wrapper element ref receiving `data-graphics-*` verification attributes. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Backing `<canvas>` element ref. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active imperative `MaterialCanvasController` instance. */
  const controllerRef = useRef<MaterialCanvasController | null>(null)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountMaterialController(
        hostRef.current,
        canvasRef.current,
        props.spec,
        props.params,
        controllerRef
      ),
    [props.spec]
  )

  useEffect(() => {
    controllerRef.current?.update(props.params)
  }, [props.params])

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part={props.spec.id}
      data-graphics-frame="0"
      className={props.className}
      style={{
        position: 'relative',
        width: props.width ?? '100%',
        minWidth: props.width ?? 200,
        height: props.height ?? 180,
        minHeight: props.height ?? 120,
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}
