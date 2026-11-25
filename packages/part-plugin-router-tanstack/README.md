# @migaia/part-plugin-router-tanstack

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的路由引擎，底层是 TanStack Router v1（`@tanstack/react-router`，锁定 1.170.46）。地址放在 TanStack 的 history 里，站内导航走 `router.navigate`，链接地址由 `router.buildLocation` 生成，每个 `router-outlet@1` 的路由表交给 TanStack 自己的匹配器。手写的 React 部件可以直接用 `useRouter`、`useLocation`、`useNavigate`、`Link`，拿到的是引擎正在驱动的同一个路由器。

页面元数据不用为它改写：路由表、`router.navigate@1`、`router-link@1` 与 `$route` 在内置引擎和本引擎上含义相同。守卫、未保存确认、标题、焦点、窗口目标、`loader` 与 `action` 仍由 `@migaia/part-plugin-router` 负责，换引擎不改变它们。

## 从这里开始

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { tanstackRouter } from '@migaia/part-plugin-router-tanstack'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), tanstackRouter({ mode: 'history' }), routerPlugin({ base: '/app' })]
})
```

`tanstackRouter` 占用路由引擎插件位 `part:router-engine`，装上它就替换了内置引擎；运行中换引擎用 `host.replace(ROUTER_ENGINE_PLUGIN, other)`。

## 手写部件

插件经 `reactProviders` 提交一个 `context` 层的根提供者（`RouterContextProvider`），装了 `@migaia/part-plugin-react` 时自动包在每个挂载的根上。提供者不渲染 TanStack 的匹配结果，页面仍由 `router-outlet@1` 挂载。手写部件里经 TanStack 发起的导航（`useNavigate`、`Link`）同样先问守卫：引擎把它报告为一次历史移动，路由插件按“恢复 → 询问 → 再导航”处理。

## 进一步

- [使用手册](./USEGUIDE.md)：装配选项、路由表翻译、TanStack API 覆盖表、错误码。
