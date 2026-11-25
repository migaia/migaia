# `@migaia/part-plugin-graphics` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is. The parts and hooks are React code and need `@migaia/part-plugin-dom` and `@migaia/part-plugin-react`; `react` and `react-dom` 19.x are peer dependencies.

## Find by scenario

| Your problem | What to write | Section |
|---|---|---|
| Draw a small sparkline, gauge or similar | `useCanvas` | [Writing a canvas part with useCanvas](#writing-a-canvas-part-with-usecanvas) |
| Background animation, particles | `animate` of `useCanvas` | [Animation and frames](#animation-and-frames) |
| Write a GLSL effect in the blueprint | `shader@1` | [Shader part](#shader-part) |
| Shader colours follow state | `u_*` props bound to `$state` | [Uniforms](#uniforms) |
| Describe a 3D scene in the editor | `scene@1` | [3D scene documents](#3d-scene-documents) |
| Really render that scene with three.js | the project's own `three-scene@1` | [Wiring a 3D engine: the three-scene skeleton](#wiring-a-3d-engine-the-three-scene-skeleton) |

## Writing a canvas part with useCanvas

A canvas part is an ordinary project part: a part descriptor, a React component calling `useCanvas`, one `bindReactComponent`, contributed by a project plugin. Here is a sparkline:

```tsx
import { definePart, definePartPluginFactory } from '@migaia/part-host'
import { useCanvas, type IFrame } from '@migaia/part-plugin-graphics'
import { bindReactComponent } from '@migaia/part-plugin-react'
import type { ReactNode, Ref } from 'react'
import { z } from 'zod'

const sparklinePart = definePart({
  id: 'sparkline@1',
  title: 'Sparkline',
  props: z.object({ values: z.array(z.number()), color: z.string().optional() })
})

type ISparklineProps = {
  readonly ref?: Ref<HTMLDivElement>
  readonly values?: readonly number[]
  readonly color?: string
}

/** Draws one frame: frame.width and frame.height are the canvas pixel size (pixel ratio applied). */
function drawSparkline(context: CanvasRenderingContext2D, frame: IFrame, props: ISparklineProps): void {
  const values = props.values ?? []
  context.clearRect(0, 0, frame.width, frame.height)
  if (values.length < 2) return
  let min = values[0] as number
  let max = min
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  const span = max - min || 1
  context.lineWidth = 2 * frame.pixelRatio
  context.strokeStyle = props.color ?? '#2563eb'
  context.beginPath()
  values.forEach((value, index) => {
    const x = (index / (values.length - 1)) * frame.width
    const y = frame.height - ((value - min) / span) * frame.height
    if (index === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.stroke()
}

/** Component: the outer div goes to the renderer (ref); useCanvas drives the canvas. */
function Sparkline(props: ISparklineProps): ReactNode {
  const canvas = useCanvas((context, frame) => drawSparkline(context, frame, props), {
    deps: [props.values, props.color]
  })
  return (
    <div ref={props.ref} style={{ height: 48 }}>
      <canvas ref={canvas} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}

export const sparklinePlugin = definePartPluginFactory<'sparkline', Record<string, never>>({
  name: 'sparkline',
  defaults: {},
  setup: () => ({ parts: [sparklinePart], implementations: [bindReactComponent(sparklinePart, Sparkline)] })
})
```

Points to note:

- `useCanvas(draw, { animate?, deps? })` returns the ref for a `<canvas>`. CSS decides the displayed size; the hook sets the bitmap to "displayed size × `devicePixelRatio`", so `frame.width` and `frame.height` are device pixels and line widths should be multiplied by `frame.pixelRatio`.
- Every render hands the latest `draw` to the hook, but it repaints only on a size change, on a change of a value in `deps` (compared item by item with `Object.is`), and on every frame with `animate`.
- The part's root element must hand its `ref` to the renderer (the outer `div` here), so the dom plugin's styles, events and aria reach the element.

## Animation and frames

```tsx
const canvas = useCanvas((context, frame) => drawParticles(context, frame), { animate: true })
```

- `frame.time` is the number of seconds since this canvas started painting; `frame.width`, `frame.height` and `frame.pixelRatio` are as above.
- Every animating canvas on the page (and `shader@1` and `useSceneFrame`) shares one `requestAnimationFrame` loop, which stops when nothing subscribes; canvases do not each start their own. The exported `frames` is that scheduler, and `prefersReducedMotion()` reads the system "reduce motion" setting.
- With `graphicsPlugin()` installed, a canvas pauses when it leaves the viewport (the dom plugin's `hidden` event source) and resumes when it comes back (`visible`).
- When the system asks for reduced motion, it paints one frame and does not join the loop.
- A throwing draw function is reported once as `GRAPHICS_DRAW_FAILED` and animation stops; a later change of `deps` retries.

## Shader part

`shader@1` runs your fragment shader over a triangle covering the canvas.

| Prop | Default | Meaning |
|---|---|---|
| `fragment` | required | GLSL ES 3.00 fragment shader source; start with `#version 300 es` and write the output as `out vec4 color` |
| `animate` | `false` | `true` repaints every frame (needed for `u_time` to move) |
| `height` | `200` | Canvas height in pixels; the width fills the container |
| `u_*` | — | Custom uniforms, see the next section |

When the source fails to compile or link, the part reports `GRAPHICS_SHADER_FAILED` with the compiler log (including line numbers) in the message, and the node shows its failed state; fixing `fragment` rebuilds it. When the WebGL context is lost it reports `GRAPHICS_CONTEXT_LOST` and recompiles once the browser restores the context.

## Uniforms

The part sets three built-in uniforms, each only when the shader declares it:

| Uniform | Type | Value |
|---|---|---|
| `u_time` | `float` | Seconds since painting started |
| `u_resolution` | `vec2` | Canvas pixel size (pixel ratio applied) |
| `u_pointer` | `vec2` | Pointer position on the canvas in pixels, origin at the bottom left (like `gl_FragCoord`); `(-1, -1)` when the pointer is not over the canvas |

Every other prop starting with `u_` is passed as a uniform: a number becomes a `float`, a number array of length 2, 3 or 4 a `vec2`, `vec3` or `vec4`. Props can be bound to state and repaint when it changes:

```json5
{ tag: 'shader@1', id: 'glow', facets: { props: { fragment: '…', u_tint: { $state: 'page.tint' }, u_strength: 0.8 } } }
```

A `u_*` prop the shader does not declare is ignored and reported once as `GRAPHICS_SHADER_FAILED`, which catches typos. Uniform locations are cached by name, so frames do not look them up again.

## 3D scene documents

The `scene` prop of `scene@1` is an engine-neutral scene document:

```json5
{
  tag: 'scene@1',
  id: 'product',
  facets: {
    props: {
      height: 320,
      scene: {
        camera: { kind: 'perspective', position: [0, 1.5, 4], target: [0, 0, 0], fov: 50 },
        lights: [
          { kind: 'ambient', intensity: 0.4 },
          { kind: 'directional', position: [3, 5, 2], intensity: 1 },
        ],
        nodes: [
          { id: 'floor', geometry: { kind: 'plane', size: [10, 10, 0] }, material: { color: '#e5e7eb' } },
          {
            id: 'box',
            geometry: { kind: 'box', size: [1, 1, 1] },
            material: { color: '#2563eb', metalness: 0.2, roughness: 0.6 },
            transform: { position: [0, 0.5, 0] },
            children: [{ id: 'badge', geometry: { kind: 'sphere', radius: 0.2 }, transform: { position: [0, 0.8, 0] } }],
          },
        ],
      },
    },
    events: { pick: { handler: 'product.pick@1' } },
  },
}
```

- The camera `kind` is `perspective` or `orthographic`; lights are `ambient`, `directional`, `point`; geometry is `box`, `sphere`, `plane` or `model` (`model` needs `url`). Node ids are unique across the whole document.
- The `graphics.scene` rule checks the document at load time (with `validateScene` from `@migaia/part-contract`); issue paths start at `scene`, for example `scene.nodes.1.geometry.url`. A `scene` bound to state is not checked.
- `scene@1` only shows a preview: camera kind and position, number of lights, an indented node tree. It declares the `pick` event (`detail: { nodeId }`), which a real 3D part emits when the user clicks an object.

## Wiring a 3D engine: the three-scene skeleton

This package contains no 3D engine. To render with three.js, the project defines its own part. Below is the full structure, with the three.js-specific function bodies left out; it is not runnable as is.

Part, rule and plugin:

```ts
// src/parts/three-scene/index.ts
import { defineRule } from '@migaia/part-contract'
import { definePart, definePartPluginFactory } from '@migaia/part-host'
import { checkSceneProp, sceneEvents, sceneMapping, sceneProps } from '@migaia/part-plugin-graphics'
import { bindReactComponent } from '@migaia/part-plugin-react'
import { ThreeScene } from './three-scene.tsx'

/** A blueprint writing three-scene@1 states in its metadata that three.js is needed. Same props and events as scene@1. */
export const threeScenePart = definePart({
  id: 'three-scene@1',
  title: '3D scene (three.js)',
  props: sceneProps,
  events: sceneEvents
})

/** The same document check as graphics.scene. */
export const threeSceneRule = defineRule({
  id: 'three-scene.scene',
  targets: ['three-scene'],
  scope: 'part',
  phase: 'authored',
  severity: 'error',
  check: checkSceneProp
})

/** Project plugin: goes into the plugins of defineProject. */
export const threeScenePlugin = definePartPluginFactory<'three-scene', Record<string, never>>({
  name: 'three-scene',
  defaults: {},
  setup: () => ({
    parts: [threeScenePart],
    rules: [threeSceneRule],
    // sceneMapping maps the pick event to the component's onPick callback
    implementations: [bindReactComponent(threeScenePart, ThreeScene, sceneMapping)]
  })
})
```

Outer component: the root element goes to the renderer, and the module holding three.js loads on first render:

```tsx
// src/parts/three-scene/three-scene.tsx
import type { ISceneProps } from '@migaia/part-plugin-graphics'
import { lazy, Suspense, type ReactNode } from 'react'

const ThreeCanvas = lazy(() => import('./three-canvas.tsx'))

export function ThreeScene(props: ISceneProps): ReactNode {
  return (
    <div ref={props.ref} data-three-scene="" style={{ height: props.height ?? 320 }}>
      <Suspense fallback={null}>
        <ThreeCanvas scene={props.scene} animate={props.animate} onPick={props.onPick} />
      </Suspense>
    </div>
  )
}
```

Canvas component: `useSceneFrame` connects three.js rendering to the shared frame loop and size tracking:

```tsx
// src/parts/three-scene/three-canvas.tsx
import type { ISceneDocument } from '@migaia/part-contract'
import { useSceneFrame, type IFrame, type ISceneProps } from '@migaia/part-plugin-graphics'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import * as THREE from 'three'

/** three.js stage of one canvas: renderer, scene, camera, and objects by node id. */
class ThreeStage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  camera: THREE.Camera = new THREE.PerspectiveCamera()
  readonly objects = new Map<string, THREE.Object3D>()

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(1) // useSceneFrame already sizes the bitmap by the pixel ratio
  }

  /** Rebuilds the scene content following the mapping table below. */
  load(document: ISceneDocument): void {
    /* clear scene and objects; build camera and lights; build nodes recursively, object.userData.nodeId = node.id */
  }

  /** Renders one frame. */
  render(frame: IFrame): void {
    this.renderer.setSize(frame.width, frame.height, false)
    /* perspective camera: camera.aspect = frame.width / frame.height; camera.updateProjectionMatrix() */
    this.renderer.render(this.scene, this.camera)
  }

  /** Node id under the click: intersect with a Raycaster, walk up to the object carrying userData.nodeId. */
  pick(event: MouseEvent<HTMLCanvasElement>): string | undefined {
    /* … */
    return undefined
  }

  dispose(): void {
    this.renderer.dispose()
  }
}

export default function ThreeCanvas(props: Omit<ISceneProps, 'ref' | 'height'>): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [stage, setStage] = useState<ThreeStage | undefined>(undefined)

  useEffect(() => {
    const next = new ThreeStage(canvasRef.current as HTMLCanvasElement)
    setStage(next)
    return () => next.dispose()
  }, [])

  useEffect(() => {
    if (stage !== undefined && props.scene !== undefined) stage.load(props.scene)
  }, [stage, props.scene])

  // with animate false it renders only on deps or size changes; with true, every frame
  useSceneFrame(canvasRef, (frame) => stage?.render(frame), {
    animate: props.animate === true,
    deps: [stage, props.scene]
  })

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%' }}
      onClick={(event) => {
        const nodeId = stage?.pick(event)
        if (nodeId !== undefined) props.onPick?.({ nodeId })
      }}
    />
  )
}
```

Mapping from the scene document to three.js:

| Scene document | three.js |
|---|---|
| `camera.kind: 'perspective'`, `fov`, `position`, `target` | `new PerspectiveCamera(fov ?? 50, width / height, 0.1, 1000)`, `position.set(...)`, `lookAt(...(target ?? [0, 0, 0]))` |
| `camera.kind: 'orthographic'` | `new OrthographicCamera(...)` with bounds from the canvas aspect ratio; `position` and `target` as above |
| `lights[].kind: 'ambient'` | `new AmbientLight(color, intensity)` |
| `lights[].kind: 'directional'` | `new DirectionalLight(color, intensity)`, `position.set(...)` |
| `lights[].kind: 'point'` | `new PointLight(color, intensity)`, `position.set(...)` |
| `geometry.kind: 'box'`, `size: [x, y, z]` | `new BoxGeometry(x, y, z)` |
| `geometry.kind: 'sphere'`, `radius` | `new SphereGeometry(radius)` |
| `geometry.kind: 'plane'`, `size: [w, h, _]` | `new PlaneGeometry(w, h)`, usually rotated -90° around x to act as a floor |
| `geometry.kind: 'model'`, `url` | `GLTFLoader`'s `loadAsync(url)`, using `gltf.scene` as the node's object |
| `material.color`, `metalness`, `roughness` | `new MeshStandardMaterial({ color, metalness, roughness })` |
| `material.map` | `new TextureLoader().load(map)` as the material's `map` |
| `transform.position`, `rotation`, `scale` | `object.position.set(...)`, `object.rotation.set(...)` (this skeleton treats the three values as radians), `object.scale.set(...)` |
| `children` | build child objects recursively, then `object.add(child)` |
| `id` | `object.userData.nodeId = id`, for `pick` to look up |
| `IFrame` `width`, `height` | `renderer.setSize(width, height, false)`, the perspective camera's `aspect` |

When it is done, add `threeScenePlugin()` to the project and change the node's `tag` in the blueprint from `scene@1` to `three-scene@1`; the scene data stays as it is.

## Error codes

Source `part.graphics`:

- `GRAPHICS_SHADER_FAILED`: a shader failed to compile or link (the message carries the compiler log with line numbers), or a `u_*` prop names a uniform the shader does not declare. Each is reported once.
- `GRAPHICS_CONTEXT_LOST`: the WebGL context was lost; the program rebuilds and repaints when it is restored.
- `GRAPHICS_CONTEXT_UNAVAILABLE`: the browser gave the shader canvas no WebGL2 context (no WebGL2 support, or the page reached its context limit); reported once, and the node shows its failed state.
- `GRAPHICS_DRAW_FAILED`: a `useCanvas` draw function or `useSceneFrame` render function threw. Reported once; animation stops and retries after `deps` change.

## Build and verify

Tests run in real Chromium (vitest browser mode).

```bash
pnpm --filter @migaia/part-plugin-graphics run fmt
pnpm --filter @migaia/part-plugin-graphics run lint
pnpm --filter @migaia/part-plugin-graphics run typecheck
pnpm --filter @migaia/part-plugin-graphics run test
```
