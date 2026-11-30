/**
 * Graphics WebGL2 fragment shader part (`graphics:shader`, `shader@1`). Exposes reactive `speed`,
 * `mix`, and `uniforms` props plus `data-uniform-speed` and `data-shader-frame` attributes for
 * browser verification.
 */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  DEFAULT_FRAGMENT_SHADER,
  mountShaderController,
  type IShaderUniformValue,
  type ShaderController
} from './controller.ts'

/** Props accepted by `GraphicsShader`. */
type IGraphicsShaderProps = {
  readonly fragment?: string
  readonly uniforms?: Readonly<Record<string, IShaderUniformValue>>
  readonly speed?: number
  readonly mix?: number
  readonly width?: number
  readonly height?: number
  readonly animate?: boolean
  readonly testId?: string
  readonly onError?: (detail: { code: string; message: string }) => void
} & IRootProps

/** Resolves a finite numeric uniform override with a fallback from `uniforms[key]`. */
function resolveNumericProp(
  direct: number | undefined,
  uniforms: Readonly<Record<string, IShaderUniformValue>> | undefined,
  uniformKey: string,
  fallback: number
): number {
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct
  /** Candidate uniform entry inside `uniforms`. */
  const fromMap = uniforms?.[uniformKey]
  if (typeof fromMap === 'number' && Number.isFinite(fromMap)) return fromMap
  return fallback
}

export default definePart({
  examples: [{ speed: 0.3, mix: 0.5, width: 320, height: 180, animate: false }],
  library: 'graphics',
  component: 'GraphicsShader',
  editor: {
    title: { zh: '着色器画布', en: 'Shader Canvas' },
    description: {
      zh: '可调节参数的实时渐变着色器画布',
      en: 'Parameter-driven real-time shader canvas'
    },
    category: { zh: '图形与特效', en: 'Graphics & Effects' }
  },
  props: {
    fragment: 'string',
    uniforms: 'object',
    speed: 'number',
    mix: 'number',
    width: 'number',
    height: 'number',
    animate: 'boolean',
    testId: 'string'
  },
  events: ['error']
})

/** Live WebGL2 fragment shader canvas (`shader@1`) with reactive uniforms and 2D fallback. */
export function GraphicsShader(props: IGraphicsShaderProps) {
  /** Wrapper element ref receiving `data-shader-frame` and `data-shader-mode`. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Backing `<canvas>` element ref. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Active imperative `ShaderController` instance for live uniform updates. */
  const controllerRef = useRef<ShaderController | null>(null)
  /** Effective shader source defaulting to the built-in GLSL ES 3.00 plasma shader. */
  const fragment =
    props.fragment && props.fragment.length > 0 ? props.fragment : DEFAULT_FRAGMENT_SHADER
  /** Effective numeric speed passed to `u_speed` and `data-uniform-speed`. */
  const speed = resolveNumericProp(props.speed, props.uniforms, 'u_speed', 1)
  /** Effective numeric blend factor passed to `u_mix` and `data-uniform-mix`. */
  const mix = resolveNumericProp(props.mix, props.uniforms, 'u_mix', 0.5)
  /** Effective canvas height in CSS pixels. */
  const height = props.height ?? 240
  /** Whether continuous shared-scheduler animation is enabled. */
  const animate = props.animate ?? true
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountShaderController(
        hostRef.current,
        canvasRef.current,
        fragment,
        {
          speed,
          mix,
          uniforms: props.uniforms,
          width: props.width,
          height,
          animate,
          onError: props.onError
        },
        controllerRef
      ),
    [fragment, props.width, height, animate]
  )

  useEffect(() => {
    controllerRef.current?.updateParams({
      speed,
      mix,
      uniforms: props.uniforms,
      width: props.width,
      height,
      animate,
      onError: props.onError
    })
  }, [speed, mix, props.uniforms, props.width, height, animate, props.onError])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-graphics-part="shader@1"
      data-uniform-speed={String(speed)}
      data-uniform-mix={String(mix)}
      data-shader-frame="0"
      className={props.className}
      style={{
        position: 'relative',
        width: props.width ?? '100%',
        height,
        overflow: 'hidden',
        ...props.style
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  )
}
