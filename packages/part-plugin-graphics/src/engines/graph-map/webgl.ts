/**
 * Raw WebGL2 instanced renderer for `graphics:graph-map` (`parts/graph-map/webgl.ts`): Renders ALL
 * edges in 1 `drawArraysInstanced(gl.LINES, ...)` call and ALL nodes in 1
 * `drawArraysInstanced(gl.TRIANGLES, ...)` call so draw-call count stays constant O(1) regardless
 * of whether the graph has 200 or 2,000+ nodes.
 */
import type { IGraphMapLayout, IGraphMapPalette, IRgbaTuple } from './types.ts'

/** Vertex shader for instanced edge segments (2 vertices per instance). */
const EDGE_VERT = `#version 300 es
precision mediump float;
layout(location = 0) in float aEnd;
layout(location = 1) in vec2 aFrom;
layout(location = 2) in vec2 aTo;
layout(location = 3) in vec4 aColor;
uniform vec2 uResolution;
out vec4 vColor;
void main() {
  vec2 pos = mix(aFrom, aTo, aEnd);
  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vColor = aColor;
}`

/** Fragment shader for instanced edge segments. */
const EDGE_FRAG = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 outColor;
void main() {
  outColor = vColor;
}`

/** Vertex shader for instanced circular nodes (6-vertex unit quad per instance). */
const NODE_VERT = `#version 300 es
precision mediump float;
layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec2 aCenter;
layout(location = 2) in float aRadius;
layout(location = 3) in vec4 aColor;
uniform vec2 uResolution;
out vec2 vLocal;
out vec4 vColor;
void main() {
  vec2 pos = aCenter + aQuad * aRadius;
  vec2 clip = (pos / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vLocal = aQuad;
  vColor = aColor;
}`

/** Fragment shader rendering antialiased circular nodes with subtle core sheen. */
const NODE_FRAG = `#version 300 es
precision mediump float;
in vec2 vLocal;
in vec4 vColor;
out vec4 outColor;
void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float alpha = vColor.a * smoothstep(1.0, 0.78, d);
  outColor = vec4(vColor.rgb, alpha);
}`

/** Compile-time fixed 6-vertex quad covering `[-1, 1]^2` for instanced node circles. */
const QUAD_VERTS = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])

/** Compile-time fixed 2-vertex endpoint selector `[0, 1]` for instanced edge segments. */
const LINE_ENDS = new Float32Array([0, 1])

/** Per-frame highlight sets resolved once in O(highlight + focus + trail + pulse). */
export type IGraphRenderHighlights = {
  readonly active: ReadonlySet<string>
  readonly trail: ReadonlySet<string>
  readonly pulse: ReadonlySet<string>
  readonly hasFocus: boolean
  readonly pulsePhase: number
}

/** Compiles and links one WebGL2 shader program, returning `null` if compilation fails. */
function buildProgram(
  gl: WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string
): WebGLProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER)
  const fs = gl.createShader(gl.FRAGMENT_SHADER)
  if (!vs || !fs) return null
  gl.shaderSource(vs, vsSrc)
  gl.compileShader(vs)
  gl.shaderSource(fs, fsSrc)
  gl.compileShader(fs)
  if (
    !gl.getShaderParameter(vs, gl.COMPILE_STATUS) ||
    !gl.getShaderParameter(fs, gl.COMPILE_STATUS)
  ) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  const prog = gl.createProgram()
  if (!prog) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog)
    return null
  }
  return prog
}

/** Picks RGBA color for a node given current highlight, trail, and pulse sets. */
export function resolveNodeColor(
  id: string,
  palette: IGraphMapPalette,
  hi: IGraphRenderHighlights
): IRgbaTuple {
  if (hi.pulse.has(id)) return palette.nodePulse
  if (hi.active.has(id)) return palette.nodeAccent
  if (hi.trail.has(id)) return palette.nodeTrail
  return hi.hasFocus ? palette.nodeDimmed : palette.nodeDefault
}

/** Picks RGBA color for an edge given its endpoint ids and active highlight sets. */
export function resolveEdgeColor(
  fromId: string,
  toId: string,
  palette: IGraphMapPalette,
  hi: IGraphRenderHighlights
): IRgbaTuple {
  if (hi.active.has(fromId) && hi.active.has(toId)) return palette.edgeAccent
  if (hi.trail.has(fromId) && hi.trail.has(toId)) return palette.edgeTrail
  return hi.hasFocus ? palette.edgeDimmed : palette.edgeDefault
}

/** Instanced WebGL2 renderer executing at most 2 draw calls per frame (1 edges + 1 nodes). */
export class GraphMapWebGLRenderer {
  /** Active WebGL2 rendering context. */
  readonly #gl: WebGL2RenderingContext
  /** Edge shader program. */
  readonly #edgeProg: WebGLProgram
  /** Node shader program. */
  readonly #nodeProg: WebGLProgram
  /** Edge vertex array object. */
  readonly #edgeVao: WebGLVertexArrayObject
  /** Static edge endpoint vertex buffer. */
  readonly #edgeEndBuf: WebGLBuffer
  /** Dynamic per-instance edge attribute buffer. */
  readonly #edgeInstBuf: WebGLBuffer
  /** Node vertex array object. */
  readonly #nodeVao: WebGLVertexArrayObject
  /** Static unit quad vertex buffer for node billboards. */
  readonly #nodeQuadBuf: WebGLBuffer
  /** Dynamic per-instance node attribute buffer. */
  readonly #nodeInstBuf: WebGLBuffer
  /** Uniform location for canvas CSS resolution in the edge shader. */
  readonly #edgeResLoc: WebGLUniformLocation | null
  /** Uniform location for canvas CSS resolution in the node shader. */
  readonly #nodeResLoc: WebGLUniformLocation | null
  /** Number of WebGL draw calls issued in the most recent `render()` call. */
  #lastDrawCalls = 0

  /** Initializes shader programs and instanced VAOs; returns `null` if WebGL2 setup fails. */
  static create(gl: WebGL2RenderingContext): GraphMapWebGLRenderer | null {
    const edgeProg = buildProgram(gl, EDGE_VERT, EDGE_FRAG)
    const nodeProg = buildProgram(gl, NODE_VERT, NODE_FRAG)
    if (!edgeProg || !nodeProg) {
      if (edgeProg) gl.deleteProgram(edgeProg)
      if (nodeProg) gl.deleteProgram(nodeProg)
      return null
    }
    const edgeVao = gl.createVertexArray()
    const nodeVao = gl.createVertexArray()
    const edgeEndBuf = gl.createBuffer()
    const edgeInstBuf = gl.createBuffer()
    const nodeQuadBuf = gl.createBuffer()
    const nodeInstBuf = gl.createBuffer()
    if (!edgeVao || !nodeVao || !edgeEndBuf || !edgeInstBuf || !nodeQuadBuf || !nodeInstBuf) {
      return null
    }
    return new GraphMapWebGLRenderer(
      gl,
      edgeProg,
      nodeProg,
      edgeVao,
      edgeEndBuf,
      edgeInstBuf,
      nodeVao,
      nodeQuadBuf,
      nodeInstBuf
    )
  }

  /** Private constructor wiring VAO attribute divisors for instanced rendering. */
  private constructor(
    gl: WebGL2RenderingContext,
    edgeProg: WebGLProgram,
    nodeProg: WebGLProgram,
    edgeVao: WebGLVertexArrayObject,
    edgeEndBuf: WebGLBuffer,
    edgeInstBuf: WebGLBuffer,
    nodeVao: WebGLVertexArrayObject,
    nodeQuadBuf: WebGLBuffer,
    nodeInstBuf: WebGLBuffer
  ) {
    this.#gl = gl
    this.#edgeProg = edgeProg
    this.#nodeProg = nodeProg
    this.#edgeVao = edgeVao
    this.#edgeEndBuf = edgeEndBuf
    this.#edgeInstBuf = edgeInstBuf
    this.#nodeVao = nodeVao
    this.#nodeQuadBuf = nodeQuadBuf
    this.#nodeInstBuf = nodeInstBuf
    this.#edgeResLoc = gl.getUniformLocation(edgeProg, 'uResolution')
    this.#nodeResLoc = gl.getUniformLocation(nodeProg, 'uResolution')

    // Edge VAO: [fromX, fromY, toX, toY, r, g, b, a] = 8 floats = 32 bytes/instance
    gl.bindVertexArray(edgeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, edgeEndBuf)
    gl.bufferData(gl.ARRAY_BUFFER, LINE_ENDS, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 4, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, edgeInstBuf)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0)
    gl.vertexAttribDivisor(1, 1)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 8)
    gl.vertexAttribDivisor(2, 1)
    gl.enableVertexAttribArray(3)
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16)
    gl.vertexAttribDivisor(3, 1)

    // Node VAO: [cx, cy, radius, r, g, b, a] = 7 floats = 28 bytes/instance
    gl.bindVertexArray(nodeVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, nodeQuadBuf)
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, nodeInstBuf)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 0)
    gl.vertexAttribDivisor(1, 1)
    gl.enableVertexAttribArray(2)
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 8)
    gl.vertexAttribDivisor(2, 1)
    gl.enableVertexAttribArray(3)
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 28, 12)
    gl.vertexAttribDivisor(3, 1)
    gl.bindVertexArray(null)
  }

  /** Returns the draw-call count executed during the last frame (always <= 2). */
  get lastDrawCalls(): number {
    return this.#lastDrawCalls
  }

  /** Uploads instanced edge/node arrays in O(V + E) and draws in at most 2 instanced calls. */
  render(
    layout: IGraphMapLayout,
    width: number,
    height: number,
    palette: IGraphMapPalette,
    hi: IGraphRenderHighlights
  ): number {
    const gl = this.#gl
    const bg = palette.backgroundRgba
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(bg[0], bg[1], bg[2], bg[3])
    gl.clear(gl.COLOR_BUFFER_BIT)

    let drawCalls = 0
    if (layout.edges.length > 0) {
      /** Packed edge instance buffer (8 floats per edge). */
      const edgeData = new Float32Array(layout.edges.length * 8)
      for (let i = 0; i < layout.edges.length; i += 1) {
        const edge = layout.edges[i]
        const from = layout.nodes[edge.fromIndex]
        const to = layout.nodes[edge.toIndex]
        const c = resolveEdgeColor(edge.fromId, edge.toId, palette, hi)
        const off = i * 8
        edgeData[off] = from.x
        edgeData[off + 1] = from.y
        edgeData[off + 2] = to.x
        edgeData[off + 3] = to.y
        edgeData[off + 4] = c[0]
        edgeData[off + 5] = c[1]
        edgeData[off + 6] = c[2]
        edgeData[off + 7] = c[3]
      }
      gl.useProgram(this.#edgeProg)
      gl.uniform2f(this.#edgeResLoc, width, height)
      gl.bindVertexArray(this.#edgeVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#edgeInstBuf)
      gl.bufferData(gl.ARRAY_BUFFER, edgeData, gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.LINES, 0, 2, layout.edges.length)
      drawCalls += 1
    }

    if (layout.nodes.length > 0) {
      /** Packed node instance buffer (7 floats per node). */
      const nodeData = new Float32Array(layout.nodes.length * 7)
      for (let i = 0; i < layout.nodes.length; i += 1) {
        const n = layout.nodes[i]
        const c = resolveNodeColor(n.id, palette, hi)
        const pulseScale = hi.pulse.has(n.id) ? 1 + 0.35 * Math.sin(hi.pulsePhase * Math.PI * 2) : 1
        const off = i * 7
        nodeData[off] = n.x
        nodeData[off + 1] = n.y
        nodeData[off + 2] = n.radius * pulseScale
        nodeData[off + 3] = c[0]
        nodeData[off + 4] = c[1]
        nodeData[off + 5] = c[2]
        nodeData[off + 6] = c[3]
      }
      gl.useProgram(this.#nodeProg)
      gl.uniform2f(this.#nodeResLoc, width, height)
      gl.bindVertexArray(this.#nodeVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#nodeInstBuf)
      gl.bufferData(gl.ARRAY_BUFFER, nodeData, gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, layout.nodes.length)
      drawCalls += 1
    }

    gl.bindVertexArray(null)
    this.#lastDrawCalls = drawCalls
    return drawCalls
  }

  /** Releases all WebGL2 buffers, VAOs, and shader programs cleanly. */
  dispose(): void {
    const gl = this.#gl
    gl.deleteBuffer(this.#edgeEndBuf)
    gl.deleteBuffer(this.#edgeInstBuf)
    gl.deleteBuffer(this.#nodeQuadBuf)
    gl.deleteBuffer(this.#nodeInstBuf)
    gl.deleteVertexArray(this.#edgeVao)
    gl.deleteVertexArray(this.#nodeVao)
    gl.deleteProgram(this.#edgeProg)
    gl.deleteProgram(this.#nodeProg)
  }
}
