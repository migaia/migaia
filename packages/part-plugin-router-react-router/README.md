# @migaia/part-plugin-router-react-router

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的路由引擎，底层是 React Router 的数据路由器（支持 `react-router` 8 及以上，peer 范围 `>=8`；仓库锁定 8.5.2，7.x 及更早不支持）。地址、历史记录、每个 `router-outlet@1` 的路由匹配和链接地址都交给 React Router；守卫、未保存确认、标题、焦点、窗口目标、`loader` 与 `action` 仍由 `@migaia/part-plugin-router` 负责，所以换引擎不改变这些行为。

蓝图不用为它改写：路由表照旧写在 `router-outlet@1` 的 `routes` 里，导航照旧用 `router.navigate@1`，读位置照旧用 `$route`。

## 从这里开始

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { reactRouterEngine } from '@migaia/part-plugin-router-react-router'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), reactRouterEngine(), routerPlugin({ base: '/app/' })]
})
```

`reactRouterEngine` 占用路由引擎插件位 `part:router-engine`，装上它就替换了路由插件的内置引擎；运行中换引擎用 `host.replace(ROUTER_ENGINE_PLUGIN, other)`。路径前缀来自路由插件的 `base` 选项，引擎不另设。

## 与手写部件共用路由器

引擎插件经 `reactProviders` 提交一个 `context` 层的根提供者，渲染器把它包在每个挂载的根上。提供者挂的是 React Router 的 `RouterProvider`，部件树是数据路由器唯一的路由，所以手写部件里的 `useLocation`、`useNavigate`、`<Link>`、`<NavLink>`、`useSearchParams`、`useBlocker` 都在同一个路由器上工作。手写部件发起的导航（`<Link>`、`useNavigate`、后退）同样经过路由插件的守卫。

## 进一步

- [使用手册](./USEGUIDE.md)：三种模式、全部选项、匹配规则、手写部件能用的 API、错误码与限制。
