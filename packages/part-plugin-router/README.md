# @migaia/part-plugin-router

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的路由插件。当前地址保存在名为 `router` 的状态命名空间里，蓝图像读其他状态一样读它；`router-outlet@1` 按路由表把对应的蓝图挂进自己，`router-link@1` 渲染成链接并在当前页时标出 `aria-current="page"`。入口不需要额外调用任何路由方法：把插件放进项目，宿主安装后路由就开始工作。

## 从这里开始

路由插件往目录里提交部件、store 和规则，所以它是项目成员，和项目的其他插件写在 `defineProject` 里：

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { routerPlugin } from '@migaia/part-plugin-router'

export default defineProject({
  name: 'site',
  plugins: [routerPlugin({ mode: 'history', base: '/app/' }), sitePlugin],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

入口仍然只有三步：创建宿主、等待就绪、挂载。

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from '../partom.config.ts'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

`site` 蓝图里放一个出口和几条链接：

```json5
{
  id: 'site',
  version: 1,
  root: {
    tag: 'nav-content@1',
    facets: {
      slots: {
        nav: [
          { tag: 'router-link@1', id: 'home-link', facets: { props: { to: '/', label: '首页' } } },
          { tag: 'router-link@1', id: 'orders-link', facets: { props: { to: '/orders', label: '订单', prefix: true } } },
        ],
        content: [
          {
            tag: 'router-outlet@1',
            id: 'outlet',
            facets: { props: { routes: { '/': 'home', '/orders': 'orders', '/orders/:id': 'order-detail' }, fallback: 'not-found' } },
          },
        ],
      },
    },
  },
}
```

## 它做什么

- **状态：** `router.path` 是当前路径（不含 `base` 和 `#`），`router.params` 是出口匹配到的路径参数，`router.query` 是查询参数。写 `router.path` 就是导航；浏览器前进、后退和手改地址栏都会更新这三个值。
- **出口：** 模式由静态段和 `:名称` 参数段组成，静态段优先；嵌套的出口只匹配外层出口剩下的路径段。换页时先卸载旧页面再挂新页面。目标蓝图没有装入时报告 `ROUTER_TARGET_MISSING` 并显示 `fallback`。
- **链接：** `hash` 模式生成 `#/…` 的 `href`，`history` 模式生成带 `base` 的路径。普通左键点击改写 `router.path`，带 Ctrl、Meta、Shift、Alt 的点击保留浏览器默认行为（例如新标签页打开）。
- **规则：** `router.routes` 检查出口的路由表：模式写错，或两个模式匹配同样的路径（如 `/a/:x` 与 `/a/:y`）时报 error。

## 选项

| 选项 | 默认值 | 作用 |
|---|---|---|
| `mode` | `'hash'` | `hash` 把路径放在 `#` 后面；`history` 用 `pushState`，需要服务器把这些路径都返回同一页面 |
| `base` | `'/'` | `history` 模式下路径的前缀 |
| `scrollReset` | `true` | 换页后把出口所在的滚动容器（没有时是页面）滚到顶部 |
| `scrollRestoration` | `true` | 后退前进时保留浏览器的滚动恢复；`false` 把 `history.scrollRestoration` 设为 `manual` |
| `preload` | `false` | 导航之外何时运行路由 `loader`：`'intent'` 悬停或聚焦链接时，`'render'` 链接渲染时 |

- **导航目标与窗口：** `router.navigate@1` 接受 `href`、`mode`（`push`、`replace`、`assign`、`reload`）、`query`、`hash`、`state`、`target`、`window`；`router.navigation@1` 给出 `{ state, canGoBack }`。
- **路由条目：** `loader` 预读、`action` 配合 `router.submit@1`、`search` 校验、路由事件与 `"*"`。
- **引擎：** 内置引擎，或经适配包使用 React Router / TanStack Router，或用 `defineRouterEngine` 自己写。

选项可以写在三处，后者覆盖前者：宿主级 `createPartHost({ config: { router: {...} } })`、工厂参数 `routerPlugin({...})`、项目参数 `project.plugin({ router: {...} })`。

导航入口、离开守卫与路由条目见 [使用手册](./USEGUIDE.md#导航与离开守卫)。导航参数、`router.navigation@1`、路由条目字段与引擎见 [路由条目](./USEGUIDE.md#路由条目) 与 [路由引擎](./USEGUIDE.md#路由引擎)。其余错误码：`NAVIGATE_UNSAFE_PATH`、`NAVIGATION_GUARD_FAILED`、`ARGS_INVALID`、`NAVIGATE_HREF_INVALID`、`NAVIGATE_WINDOW_UNAVAILABLE`、`ROUTE_ACTION_MISSING`、`ROUTE_SEARCH_INVALID`。

## 错误码（source `part.router`）

`ROUTER_TARGET_MISSING`：路由匹配到的蓝图没有装入。经宿主 `onError` 报告一次，出口改为显示 `fallback`，没有 `fallback` 时保持空白。
