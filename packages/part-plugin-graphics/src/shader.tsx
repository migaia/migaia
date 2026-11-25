/**
 * Pure WebGL2 fragment shader React component (`ShaderView`) for `graphics:shader`, driving a
 * full-screen triangle with built-in `u_time`, `u_resolution`, `u_pointer`, and custom `uniforms`.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Props for `ShaderView`. */
export type IShaderViewProps = {
  readonly fragment: string
  readonly uniforms?: Readonly<Record<string, number | readonly number[]>>
  readonly width?: number
  readonly height?: number
  readonly animate?: boolean
  readonly onError?: (message: string) => void
}

/** Full-screen triangle vertex shader (GLSL ES 3.00). */
const VERTEX_SHADER = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`

/** Compiles a single WebGL2 shader stage, returning the shader or compiler info log. */
function compileStage(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | string {
  /** Created shader handle. */
  const shader = gl.createShader(type)
  if (!shader) return 'failed to create shader'
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return shader
  /** Compiler error log. */
  const log = gl.getShaderInfoLog(shader) ?? 'shader compile error'
  gl.deleteShader(shader)
  return log
}

/** Renders a live WebGL2 fragment shader with DPR sizing and optional `requestAnimationFrame` loop. */
export function ShaderView({
  fragment,
  uniforms,
  width,
  height = 240,
  animate = true,
  onError
}: IShaderViewProps): ReactNode {
  /** Canvas element ref. */
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  /** Latest error message surfaced when WebGL2 or compilation fails. */
  const [errorText, setErrorText] = useState<string | undefined>()
  /** Latest uniforms object read on every frame. */
  const uniformsRef = useRef(uniforms)
  uniformsRef.current = uniforms
  /** Latest error callback. */
  const errorRef = useRef(onError)
  errorRef.current = onError

  useEffect(() => {
    /** Mounted canvas element. */
    const canvas = canvasRef.current
    if (!canvas) return undefined
    /** WebGL2 rendering context. */
    const gl = canvas.getContext('webgl2')
    if (!gl) {
      setErrorText('WebGL2 unavailable')
      errorRef.current?.('WebGL2 unavailable')
      return undefined
    }
    /** Compiled vertex stage. */
    const vert = compileStage(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
    if (typeof vert === 'string') {
      setErrorText(vert)
      errorRef.current?.(vert)
      return undefined
    }
    /** Compiled fragment stage. */
    const frag = compileStage(gl, gl.FRAGMENT_SHADER, fragment)
    if (typeof frag === 'string') {
      gl.deleteShader(vert)
      setErrorText(frag)
      errorRef.current?.(frag)
      return undefined
    }
    /** Linked shader program. */
    const program = gl.createProgram()
    if (!program) return undefined
    gl.attachShader(program, vert)
    gl.attachShader(program, frag)
    gl.linkProgram(program)
    gl.deleteShader(vert)
    gl.deleteShader(frag)
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
      /** Link error log. */
      const log = gl.getProgramInfoLog(program) ?? 'program link error'
      gl.deleteProgram(program)
      setErrorText(log)
      errorRef.current?.(log)
      return undefined
    }
    setErrorText(undefined)

    /** Full-screen triangle vertex buffer. */
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    /** Position attribute location. */
    const pos = gl.getAttribLocation(program, 'position')
    if (pos >= 0) {
      gl.enableVertexAttribArray(pos)
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
    }

    /** Animation frame start time. */
    const start = performance.now()
    /** Active rAF id. */
    let rafId: number | undefined

    /** Draws one frame. */
    const draw = (now: number) => {
      /** Device pixel ratio. */
      const dpr = globalThis.devicePixelRatio || 1
      /** Logical canvas bounds. */
      const rect = canvas.getBoundingClientRect()
      /** Physical backing width. */
      const w = Math.max(1, Math.round((width ?? rect.width) * dpr))
      /** Physical backing height. */
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.useProgram(program)
      /** Time uniform location. */
      const uTime = gl.getUniformLocation(program, 'u_time')
      if (uTime) gl.uniform1f(uTime, (now - start) / 1000)
      /** Resolution uniform location. */
      const uRes = gl.getUniformLocation(program, 'u_resolution')
      if (uRes) gl.uniform2f(uRes, w, h)
      for (const [name, value] of Object.entries(uniformsRef.current ?? {})) {
        /** Custom uniform location. */
        const loc = gl.getUniformLocation(program, name)
        if (!loc) continue
        if (typeof value === 'number') gl.uniform1f(loc, value)
        else if (value.length === 2) gl.uniform2f(loc, value[0] ?? 0, value[1] ?? 0)
        else if (value.length === 3) gl.uniform3f(loc, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0)
        else if (value.length >= 4)
          gl.uniform4f(loc, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 0)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (animate) rafId = requestAnimationFrame(draw)
    }

    draw(performance.now())
    return () => {
      if (rafId !== undefined) cancelAnimationFrame(rafId)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }, [fragment, width, height, animate])

  return (
    <div style={{ position: 'relative', width: width ?? '100%', height }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
      {errorText ? (
        <div data-graphics-error="" style={{ position: 'absolute', inset: 8, color: '#ef4444' }}>
          {errorText}
        </div>
      ) : null}
    </div>
  )
}
