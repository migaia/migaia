# @migaia/part-plugin-graphics

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的图形能力，不依赖任何第三方图形库：

- **`useCanvas`**：项目写自己的 canvas 部件时用的 React hook。它让画布位图跟随元素尺寸与像素比，在尺寸或依赖变化时重画，需要动画时接入全页共用的一个 `requestAnimationFrame` 循环，元素离开视口时暂停，系统要求减少动态效果时只画一帧。
- **`shader@1`**：在蓝图里写 WebGL2 片元着色器的部件。以 `u_` 开头的属性就是 uniform，可以绑定状态。
- **`scene@1`**：以 3D 场景文档为属性的部件，只显示元数据预览（相机、灯光数量、节点树）。项目需要真正的 3D 渲染时，定义自己的部件（例如 `three-scene@1`），复用本包导出的 `sceneProps`、`sceneEvents`、`checkSceneProp`、`sceneMapping` 与 `useSceneFrame`。

## 从这里开始

`graphicsPlugin()` 往目录里提交 `shader@1` 和 `scene@1`，所以放在项目里；它没有选项：

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { graphicsPlugin } from '@migaia/part-plugin-graphics'

export default defineProject({ name: 'site', plugins: [graphicsPlugin(), sitePlugin] })
```

入口不变：

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

一个随时间变色、颜色由状态决定的着色器节点：

```ts
await host.blueprint.load({
  id: 'hero',
  version: 1,
  root: {
    tag: 'shader@1',
    id: 'glow',
    facets: {
      props: {
        animate: true,
        height: 240,
        u_tint: { $state: 'page.tint' }, // 例如 [0.2, 0.5, 1]
        fragment: `#version 300 es
precision highp float;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec3 u_tint;
out vec4 color;
void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  color = vec4(u_tint * (0.6 + 0.4 * sin(u_time + uv.x * 6.0)), 1.0);
}`
      }
    }
  }
})
```

## 为什么真实 3D 是另一个部件

远端只保存蓝图（部件 id 和属性），渲染代码在本地插件里，按部件 id 找到。渲染方式不同，部件 id 就不同：蓝图写 `three-scene@1` 时，能力清单里有它，没装这个部件的客户端在下发检查时就会拒收，编辑器和 doctor 也能看出这里需要 3D 引擎。`scene@1` 与 `three-scene@1` 的属性形状相同，从预览换成真 3D 只要改节点的 `tag`，场景数据不动。

## useCanvas 与插件

`useCanvas` 在没有安装 `graphicsPlugin()` 时也能用：尺寸改用浏览器的 `ResizeObserver`，不跟踪是否在视口内，错误打印到控制台。装了插件后，尺寸与可见性改由 dom 插件的 `resize`、`visible`、`hidden` 事件源提供，错误经宿主 `onError` 报告。

## 错误码（source `part.graphics`）

`GRAPHICS_SHADER_FAILED`（着色器编译或链接失败，或 `u_*` 属性在着色器里没有声明）、`GRAPHICS_CONTEXT_LOST`（WebGL 上下文丢失；恢复后自动重建并重绘）、`GRAPHICS_CONTEXT_UNAVAILABLE`（浏览器没有给着色器画布 WebGL2 上下文）、`GRAPHICS_DRAW_FAILED`（`useCanvas` 的绘制函数或 `useSceneFrame` 的渲染函数抛错）。
