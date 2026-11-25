# `@migaia/part-plugin-graphics` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。部件和 hook 都是 React 代码，需要 `@migaia/part-plugin-dom` 与 `@migaia/part-plugin-react`；`react`、`react-dom` 19.x 是 peer 依赖。

## 按场景查找

| 你遇到的问题 | 写法 | 看这一节 |
|---|---|---|
| 画一个迷你折线、仪表盘之类的小图 | `useCanvas` | [用 useCanvas 写 canvas 部件](#用-usecanvas-写-canvas-部件) |
| 背景动画、粒子效果 | `useCanvas` 的 `animate` | [动画与帧](#动画与帧) |
| 在蓝图里写一段 GLSL 效果 | `shader@1` | [着色器部件](#着色器部件) |
| 着色器颜色随状态变化 | `u_*` 属性绑定 `$state` | [uniform](#uniform) |
| 在编辑器里描述一个 3D 场景 | `scene@1` | [3D 场景文档](#3d-场景文档) |
| 用 three.js 真正渲染这个场景 | 项目自己的 `three-scene@1` | [接入 3D 引擎：three-scene 骨架](#接入-3d-引擎three-scene-骨架) |

## 用 useCanvas 写 canvas 部件

canvas 部件是项目自己的普通部件：一个部件描述、一个用 `useCanvas` 的 React 组件、一次 `bindReactComponent`，由项目插件提交。下面是一个迷你折线：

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

/** 画一帧：frame.width、frame.height 是画布的像素尺寸（已乘像素比）。 */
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

/** 组件：外层 div 交给渲染器（ref），画布由 useCanvas 驱动。 */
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

要点：

- `useCanvas(draw, { animate?, deps? })` 返回给 `<canvas>` 的 ref。画布的显示尺寸由 CSS 决定，位图尺寸由 hook 设为“显示尺寸 × `devicePixelRatio`”，所以 `frame.width`、`frame.height` 已经是设备像素，线宽之类要乘 `frame.pixelRatio`。
- 每次渲染都把最新的 `draw` 交给 hook，但只在三种时候真正重画：尺寸变化、`deps` 里的值变化（逐项 `Object.is` 比较）、开启 `animate` 后的每一帧。
- 部件根元素要把 `ref` 交给渲染器（这里是外层 `div`），dom 插件的样式、事件和 aria 才能落到元素上。

## 动画与帧

```tsx
const canvas = useCanvas((context, frame) => drawParticles(context, frame), { animate: true })
```

- `frame.time` 是从这块画布开始绘制起经过的秒数，`frame.width`、`frame.height`、`frame.pixelRatio` 同上。
- 全页所有开启 `animate` 的画布（以及 `shader@1`、`useSceneFrame`）共用一个 `requestAnimationFrame` 循环：没有订阅者时循环停止，不会每块画布各开一个。导出的 `frames` 是这个调度器，`prefersReducedMotion()` 读取系统的“减少动态效果”设置。
- 装了 `graphicsPlugin()` 时，画布离开视口（dom 插件的 `hidden` 事件源）后暂停，回到视口（`visible`）后继续。
- 系统要求减少动态效果时只画一帧，不进入循环。
- 绘制函数抛错时报告一次 `GRAPHICS_DRAW_FAILED`，动画停止；之后 `deps` 变化时会重试。

## 着色器部件

`shader@1` 用一个铺满画布的三角形运行你写的片元着色器。

| 属性 | 默认值 | 说明 |
|---|---|---|
| `fragment` | 必填 | GLSL ES 3.00 片元着色器源码，第一行写 `#version 300 es`，输出变量写 `out vec4 color` |
| `animate` | `false` | `true` 时逐帧重画（`u_time` 才会动） |
| `height` | `200` | 画布高度（像素），宽度占满容器 |
| `u_*` | — | 自定义 uniform，见下一节 |

着色器源码编译或链接失败时报告 `GRAPHICS_SHADER_FAILED`，消息里带编译器的日志（含行号），节点显示失败状态；改好 `fragment` 后自动重建。WebGL 上下文丢失时报告 `GRAPHICS_CONTEXT_LOST`，浏览器恢复上下文后重新编译。

## uniform

部件自己设置三个内置 uniform，着色器声明了才会设置：

| uniform | 类型 | 值 |
|---|---|---|
| `u_time` | `float` | 秒数，从开始绘制算起 |
| `u_resolution` | `vec2` | 画布的像素尺寸（已乘像素比） |
| `u_pointer` | `vec2` | 指针在画布上的像素位置，原点在左下角（与 `gl_FragCoord` 一致）；指针不在画布上时为 `(-1, -1)` |

其他以 `u_` 开头的属性都作为 uniform 传入：数字对应 `float`，长度 2、3、4 的数字数组对应 `vec2`、`vec3`、`vec4`。属性可以绑定状态，状态变化时重画：

```json5
{ tag: 'shader@1', id: 'glow', facets: { props: { fragment: '…', u_tint: { $state: 'page.tint' }, u_strength: 0.8 } } }
```

着色器里没有声明的 `u_*` 属性被忽略，并报告一次 `GRAPHICS_SHADER_FAILED`，方便发现拼写错误。uniform 的位置按名字缓存，逐帧绘制不重复查询。

## 3D 场景文档

`scene@1` 的 `scene` 属性是一份与引擎无关的场景文档：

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

- 相机 `kind` 是 `perspective` 或 `orthographic`；灯光是 `ambient`、`directional`、`point`；几何是 `box`、`sphere`、`plane`、`model`（`model` 必须有 `url`）。节点 id 在整份文档里唯一。
- 规则 `graphics.scene` 在装载时检查文档（调用 `@migaia/part-contract` 的 `validateScene`），问题的路径从 `scene` 开始，例如 `scene.nodes.1.geometry.url`。`scene` 绑定状态时不检查。
- `scene@1` 只显示预览：相机类型与位置、灯光数量、缩进的节点树。它声明了 `pick` 事件（`detail: { nodeId }`），真正的 3D 部件在用户点中某个物体时发出它。

## 接入 3D 引擎：three-scene 骨架

本包不包含任何 3D 引擎。要用 three.js 渲染，项目自己定义一个部件。下面是完整的结构，省略了与 three.js 细节有关的函数体，不能直接运行。

部件、规则与插件：

```ts
// src/parts/three-scene/index.ts
import { defineRule } from '@migaia/part-contract'
import { definePart, definePartPluginFactory } from '@migaia/part-host'
import { checkSceneProp, sceneEvents, sceneMapping, sceneProps } from '@migaia/part-plugin-graphics'
import { bindReactComponent } from '@migaia/part-plugin-react'
import { ThreeScene } from './three-scene.tsx'

/** 蓝图写 three-scene@1，元数据就说明这里需要 three.js。属性和事件与 scene@1 相同。 */
export const threeScenePart = definePart({
  id: 'three-scene@1',
  title: '3D scene (three.js)',
  props: sceneProps,
  events: sceneEvents
})

/** 与 graphics.scene 相同的文档检查。 */
export const threeSceneRule = defineRule({
  id: 'three-scene.scene',
  targets: ['three-scene'],
  scope: 'part',
  phase: 'authored',
  severity: 'error',
  check: checkSceneProp
})

/** 项目插件：放进 defineProject 的 plugins。 */
export const threeScenePlugin = definePartPluginFactory<'three-scene', Record<string, never>>({
  name: 'three-scene',
  defaults: {},
  setup: () => ({
    parts: [threeScenePart],
    rules: [threeSceneRule],
    // sceneMapping 把 pick 事件映射为组件的 onPick 回调
    implementations: [bindReactComponent(threeScenePart, ThreeScene, sceneMapping)]
  })
})
```

外层组件：根元素交给渲染器，three.js 所在的模块在第一次渲染时才加载：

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

画布组件：`useSceneFrame` 把 three.js 的渲染接入共享帧循环和尺寸跟随：

```tsx
// src/parts/three-scene/three-canvas.tsx
import type { ISceneDocument } from '@migaia/part-contract'
import { useSceneFrame, type IFrame, type ISceneProps } from '@migaia/part-plugin-graphics'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import * as THREE from 'three'

/** 一块画布上的 three.js 舞台：渲染器、场景、相机，以及按节点 id 找到的物体。 */
class ThreeStage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  camera: THREE.Camera = new THREE.PerspectiveCamera()
  readonly objects = new Map<string, THREE.Object3D>()

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(1) // 画布位图尺寸已由 useSceneFrame 按像素比设置
  }

  /** 按下面的映射表重建场景内容。 */
  load(document: ISceneDocument): void {
    /* 清空 scene 与 objects；建相机、灯光；递归建节点，object.userData.nodeId = node.id */
  }

  /** 渲染一帧。 */
  render(frame: IFrame): void {
    this.renderer.setSize(frame.width, frame.height, false)
    /* 透视相机：camera.aspect = frame.width / frame.height; camera.updateProjectionMatrix() */
    this.renderer.render(this.scene, this.camera)
  }

  /** 点中的节点 id：Raycaster 求交，向上找到带 userData.nodeId 的物体。 */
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

  // animate 为 false 时只在 deps 或尺寸变化时渲染；为 true 时逐帧渲染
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

场景文档到 three.js 的映射：

| 场景文档 | three.js |
|---|---|
| `camera.kind: 'perspective'`、`fov`、`position`、`target` | `new PerspectiveCamera(fov ?? 50, 宽 / 高, 0.1, 1000)`，`position.set(...)`，`lookAt(...(target ?? [0, 0, 0]))` |
| `camera.kind: 'orthographic'` | `new OrthographicCamera(...)`，按画布宽高比设置左右上下边界，`position` 与 `target` 同上 |
| `lights[].kind: 'ambient'` | `new AmbientLight(color, intensity)` |
| `lights[].kind: 'directional'` | `new DirectionalLight(color, intensity)`，`position.set(...)` |
| `lights[].kind: 'point'` | `new PointLight(color, intensity)`，`position.set(...)` |
| `geometry.kind: 'box'`、`size: [x, y, z]` | `new BoxGeometry(x, y, z)` |
| `geometry.kind: 'sphere'`、`radius` | `new SphereGeometry(radius)` |
| `geometry.kind: 'plane'`、`size: [w, h, _]` | `new PlaneGeometry(w, h)`，通常再绕 x 轴转 -90° 作为地面 |
| `geometry.kind: 'model'`、`url` | `GLTFLoader` 的 `loadAsync(url)`，把 `gltf.scene` 作为该节点的物体 |
| `material.color`、`metalness`、`roughness` | `new MeshStandardMaterial({ color, metalness, roughness })` |
| `material.map` | `new TextureLoader().load(map)` 作为材质的 `map` |
| `transform.position`、`rotation`、`scale` | `object.position.set(...)`、`object.rotation.set(...)`（本骨架把三个值当作弧度）、`object.scale.set(...)` |
| `children` | 递归建子物体后 `object.add(child)` |
| `id` | `object.userData.nodeId = id`，供 `pick` 反查 |
| `IFrame` 的 `width`、`height` | `renderer.setSize(width, height, false)`，透视相机的 `aspect` |

完成后把 `threeScenePlugin()` 加进项目，把蓝图里节点的 `tag` 从 `scene@1` 改成 `three-scene@1`，场景数据不用动。

## 错误码

source 为 `part.graphics`：

- `GRAPHICS_SHADER_FAILED`：着色器编译或链接失败（消息带编译日志与行号），或 `u_*` 属性在着色器里没有声明。各报告一次。
- `GRAPHICS_CONTEXT_LOST`：WebGL 上下文丢失；恢复后自动重建程序并重绘。
- `GRAPHICS_CONTEXT_UNAVAILABLE`：浏览器没有给着色器画布 WebGL2 上下文（不支持 WebGL2，或页面的上下文数量到了上限）；只报告一次，节点显示失败状态。
- `GRAPHICS_DRAW_FAILED`：`useCanvas` 的绘制函数或 `useSceneFrame` 的渲染函数抛错。报告一次，动画停止，`deps` 变化后重试。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式）。

```bash
pnpm --filter @migaia/part-plugin-graphics run fmt
pnpm --filter @migaia/part-plugin-graphics run lint
pnpm --filter @migaia/part-plugin-graphics run typecheck
pnpm --filter @migaia/part-plugin-graphics run test
```
