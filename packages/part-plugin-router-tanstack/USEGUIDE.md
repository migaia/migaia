# @migaia/part-plugin-router-tanstack 使用手册

[English](./USEGUIDE.en.md) · [README](./README.md)

part 宿主把“地址怎么变、哪条路由匹配”交给路由引擎。本包是基于 TanStack Router v1 的引擎；守卫链、站内路径检查、`once` 清空、标题与焦点、`assign`/`reload`/窗口目标、`loader` 与 `action` 都留在 `@migaia/part-plugin-router`。

## 装配选项

`tanstackRouter(options)` 返回引擎插件。选项在创建插件时检查，不合法时抛 `TypeError`（`part.router.tanstack` `ENGINE_OPTION_INVALID`），消息里写明是哪个选项。

| 选项 | 作用 | 缺省 |
|---|---|---|
| `mode` | `history`（`createBrowserHistory`）、`hash`（`createHashHistory`）、`memory`（`createMemoryHistory`，测试与嵌入） | `history` |
| `initialEntries` | `memory` 模式的起始地址，每项以 `/` 开头 | `['/']` |
| `caseSensitive` | 匹配区分大小写 | `false` |
| `trailingSlash` | `always`、`never`、`preserve` | `never` |
| `viewTransition` | 导航时用 `document.startViewTransition`（浏览器支持时） | `false` |
| `wrap` | 包在路由器上下文外面的组件（TanStack `Wrap`） | 无 |
| `context` | 手写代码经路由器读取的上下文对象（TanStack `context`） | 无 |

路径前缀不是本包选项：引擎从上下文读路由插件的 `base`（`routerPlugin({ base })`），交给 TanStack `basepath`。每个宿主换代都新建一份 TanStack history 与路由器，旧引擎释放时撤掉 history 的监听。`memory` 模式换代时新引擎从旧引擎最后的地址开始。

## 位置与导航

- `$route.path` 是 TanStack 解析后的路径（去掉 `base`，除根外无尾 `/`）；`$route.query` 是字符串记录：引擎给路由器装了自己的 `parseSearch`/`stringifySearch`，查询不做 JSON 解析。
- `$route.state` 存在 TanStack history 状态的 `partState` 键下；TanStack 自己的记账键不会出现在 `$route.state` 里。
- 引擎的 `navigate` 调 `router.navigate({ to, search, hash, state, replace, mask })`；中止信号已触发时不改地址。历史状态里另记一个导航编号（`partNavigation` 键），用来认出引擎自己写的条目。
- 路由掩码：`router.navigate@1`、`router-link@1` 的 `mask` 交给 TanStack 的路由掩码，地址栏显示掩码地址，`$route` 读真实目标，`router-link@1` 的 `href` 是掩码地址。
- 手写部件经 TanStack 发起的 `push`、`replace`（`useNavigate`、`<Link>`、`router.navigate`）：引擎在 TanStack history 上登记一个阻止器（不注册 `beforeunload`，离开页面由 `page-leave` 负责），在生效前拦下，下一个微任务里调 `historyMoved(next, { mode, mask })`，`mode` 取 TanStack 的 history 动作；路由插件询问守卫，放行后按同一方式提交，历史只多一条（`replace` 不多），手写导航带的掩码作为 `mask` 一并交给路由插件，提交时仍显示在地址栏。守卫否决时，手写代码拿到的 `navigate` promise 与 TanStack 自带阻止器挡下时一样，到下一次导航完成才结束，不要等它。
- 浏览器前进后退、手改 hash，以及带 `ignoreBlocker` 绕过阻止器的导航都已生效：引擎先通知订阅者，再按 `pop` 调 `historyMoved`，由路由插件恢复、询问守卫后再导航。

## 路由表翻译

| 元数据（`router-outlet@1` 的 `routes`） | TanStack |
|---|---|
| `"/t/:tenant/w/:workspace"` | `createRoute({ path: '/t/$tenant/w/$workspace' })` |
| 外层出口按前缀匹配 | 每条路由带一个 `$` 子路由，剩余段交给内层出口（`start`、`consumed`） |
| `"/"` | 索引路由；没有 `"*"` 时也按前缀接住其余路径（与内置引擎相同） |
| `"*"` | 根级 `$` 路由：没有别的匹配，或只有 `"/"` 匹配而还剩段时命中，消费剩余全部段；优先于出口的 `fallback` |
| `blueprint`、`redirect`、`title`、`focus`、`loader`、`action`、`search` | 不交给 TanStack：路由插件自己处理（`loader` 预读、`router.submit@1`、`search` 校验、`$route.matched`、`router.navigation@1`、路由事件、`scrollRestoration` 与 `preload` 选项都由路由插件实现，与引擎无关） |

每个出口一棵 TanStack 路由树，由一个只用于匹配的 TanStack 路由器持有；静态段先于参数段、参数段先于 `$` 由 TanStack 自己排序，本包不排序。

## 覆盖表

`test/coverage-table.ts` 列出 1.170.46 的全部公开导出，以及其选项、参数和返回类型的每个成员，共 504 行；每组按锁定版本声明的 `keyof` 写成记录类型，升级后多出或少了成员时 `typecheck:test` 直接失败。每行是“元数据”、“装配”或“不适用（附原因）”，`test/coverage.test.tsx` 为每行运行检查：映射到路由插件功能的行在 TanStack 引擎的宿主里驱动该功能（匹配条目、导航状态、路由事件、`loader` 预读、`search` 校验、`action` 跳转、滚动与预读选项、`boundary` 层、掩码）。没有待定行。

## 错误码

| 域 | 码 | 场景 |
|---|---|---|
| `part.router.tanstack` | `ENGINE_OPTION_INVALID` | 装配选项不合法；`TypeError`，创建插件时抛出 |

中止一律原样结束，不加码。
