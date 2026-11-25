# @migaia/part-plugin-graphics

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

Graphics for part hosts, with no third-party graphics library:

- **`useCanvas`**: the React hook a project uses to write its own canvas parts. It keeps the canvas bitmap at the element size and pixel ratio, repaints when the size or dependencies change, joins the page's single shared `requestAnimationFrame` loop when animating, pauses while the element is out of view, and paints only one frame when the system asks for reduced motion.
- **`shader@1`**: a part whose WebGL2 fragment shader is written in the blueprint. Props starting with `u_` are uniforms and can be bound to state.
- **`scene@1`**: a part taking a 3D scene document as a prop and showing only a metadata preview (camera, number of lights, node tree). For real 3D rendering a project defines its own part (for example `three-scene@1`) and reuses this package's `sceneProps`, `sceneEvents`, `checkSceneProp`, `sceneMapping` and `useSceneFrame`.

## Start here

`graphicsPlugin()` contributes `shader@1` and `scene@1` to the catalog, so it goes into the project; it has no options:

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { graphicsPlugin } from '@migaia/part-plugin-graphics'

export default defineProject({ name: 'site', plugins: [graphicsPlugin(), sitePlugin] })
```

The entry does not change:

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

A shader node whose colour pulses over time and whose tint comes from state:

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
        u_tint: { $state: 'page.tint' }, // for example [0.2, 0.5, 1]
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

## Why real 3D is a different part

The remote side stores only blueprints (part ids and props); rendering code lives in local plugins and is found by part id. A different renderer means a different part id: when a blueprint says `three-scene@1`, the capability manifest lists it, a client without that part rejects the version at the delivery check, and the editor and doctor can see that a 3D engine is needed here. `scene@1` and `three-scene@1` take props of the same shape, so switching from preview to real 3D only changes the node's `tag`; the scene data stays.

## useCanvas and the plugin

`useCanvas` also works without `graphicsPlugin()`: size then comes from the browser's `ResizeObserver`, visibility is not tracked, and errors go to the console. With the plugin installed, size and visibility come from the dom plugin's `resize`, `visible` and `hidden` event sources, and errors are reported through the host's `onError`.

## Error codes (source `part.graphics`)

`GRAPHICS_SHADER_FAILED` (a shader failed to compile or link, or a `u_*` prop names a uniform the shader does not declare), `GRAPHICS_CONTEXT_LOST` (the WebGL context was lost; it rebuilds and repaints when restored), `GRAPHICS_CONTEXT_UNAVAILABLE` (the browser gave the shader canvas no WebGL2 context), `GRAPHICS_DRAW_FAILED` (a `useCanvas` draw function or `useSceneFrame` render function threw).
