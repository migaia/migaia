/**
 * Graphics Three.js 3D rotating mesh part (`graphics:three-scene`). Lazily imports `three` only
 * when rendered, never imported by `graphics:shader` or `graphics:scene`, and exposes
 * `data-three-ready="true"` and `data-three-rotation` for verification.
 */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { createGraphicsError } from '../../error-code.ts'
import { graphicsText } from '../../text.ts'
import {
  mountThreeSceneController,
  type IThreeMeshKind,
  type ThreeSceneController
} from '../../engines/three-scene/controller.ts'

/** Props accepted by `GraphicsThreeScene`. */
type IGraphicsThreeSceneProps = {
  readonly speed?: number
  readonly color?: string
  readonly mesh?: string
  readonly width?: number
  readonly height?: number
  readonly animate?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'renders a three.js scene on a WebGL canvas', kind: 'native-render' },
  examples: [
    {
      testId: 'graphics-three-scene',
      speed: 0.3,
      color: '#60a5fa',
      mesh: 'icosahedron',
      width: 320,
      height: 200,
      animate: false
    }
  ],
  library: 'graphics',
  component: 'GraphicsThreeScene',
  editor: {
    title: { zh: '三维舞台', en: '3D Stage' },
    description: { zh: '可旋转的三维几何体展示舞台', en: 'Interactive rotating 3D mesh stage' },
    category: { zh: '图形与特效', en: 'Graphics & Effects' },
    examples: [
      { speed: 0.3, color: '#60a5fa', mesh: 'icosahedron', width: 320, height: 200, animate: false }
    ]
  },
  props: {
    speed: 'number',
    color: 'string',
    mesh: { type: 'string', options: ['cube', 'icosahedron', 'torus'] },
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  },
  events: []
})

/** Meshes this part can render (fixed set, matches `IThreeMeshKind`). */
const SUPPORTED_MESHES: ReadonlySet<string> = new Set(['cube', 'icosahedron', 'torus'])

/** Returns `mesh` when renderable (default `cube`), else throws `GRAPHICS_UNSUPPORTED_MESH`. */
function resolveMesh(mesh: string | undefined): IThreeMeshKind {
  if (mesh === undefined) return 'cube'
  if (SUPPORTED_MESHES.has(mesh)) return mesh as IThreeMeshKind
  throw createGraphicsError('UNSUPPORTED_MESH', graphicsText.unsupportedMesh(mesh))
}

/** Lazily loaded Three.js 3D rotating mesh scene with graceful 2D wireframe fallback. */
export function GraphicsThreeScene(props: IGraphicsThreeSceneProps) {
  /** Host wrapper ref receiving `data-three-ready` and `data-three-rotation`. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Target `<canvas>` element ref. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active imperative `ThreeSceneController` ref for live parameter updates. */
  const controllerRef = useRef<ThreeSceneController | null>(null)
  /** Effective rotation speed multiplier. */
  const speed = typeof props.speed === 'number' && Number.isFinite(props.speed) ? props.speed : 1
  /** Effective mesh hex/CSS tint color. */
  const color = props.color ?? '#38bdf8'
  /**
   * Selected 3D mesh primitive; an unsupported value throws so the node boundary shows its
   * fallback.
   */
  const mesh = resolveMesh(props.mesh)
  /** Effective canvas height in CSS pixels. */
  const height = props.height ?? 260
  /** Whether continuous shared-scheduler animation is enabled. */
  const animate = props.animate ?? true
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountThreeSceneController(
        hostRef.current,
        canvasRef.current,
        { speed, color, mesh, width: props.width, height, animate },
        controllerRef
      ),
    [mesh, props.width, height, animate]
  )

  useEffect(() => {
    controllerRef.current?.updateParams({ speed, color, mesh, width: props.width, height, animate })
  }, [speed, color, mesh, props.width, height, animate])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part="three-scene"
      data-three-ready="false"
      data-three-rotation="0.000"
      className={props.className}
      style={{
        position: 'relative',
        width: props.width ?? '100%',
        height,
        background: '#0f172a',
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}
