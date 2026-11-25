# @migaia/part-plugin-router-react-router 使用手册

[English](./USEGUIDE.en.md) · [README](./README.md)

## 引擎负责什么

part 宿主的路由插件把“地址怎么变、哪条路由匹配”交给路由引擎。本包的引擎建一个 React Router 数据路由器，负责：

- 当前位置（`$route` 的 `path`、`query`、`hash`、`state`）；
- 历史记录：`push`、`replace`、前进后退；
- 路由掩码：`router.navigate@1`、`router-link@1` 的 `mask` 交给 React Router 的 `mask`，地址栏显示掩码地址，`$route` 读真实目标；`router-link@1` 的 `href` 是掩码地址；
- 每个已挂载 `router-outlet@1` 的路由匹配；
- `router-link@1` 的 `href`。

守卫与未保存确认、`once` 清空、标题与焦点、`assign`/`reload`/窗口目标、`loader` 预读与 `action` 都还在路由插件里，换引擎不改变它们。

## 装配选项

`reactRouterEngine(options)` 返回引擎插件。选项在创建插件时检查，不合法时抛 `TypeError`（`part.router.react-router` 的 `ENGINE_OPTION_INVALID`）。

| 选项 | 作用 |
|---|---|
| `mode` | `browser`（缺省，`createBrowserRouter`，路径在地址栏）、`hash`（`createHashRouter`，路径在 `#` 后）、`memory`（`createMemoryRouter`，不碰地址栏，用于测试与嵌入） |
| `window` | `browser`、`hash` 模式下使用的窗口（例如 iframe 的窗口）；`memory` 模式不接受 |
| `initialEntries` | 只用于 `memory`：起始的历史条目（路径或部分位置对象） |
| `initialIndex` | 只用于 `memory`：起始条目的下标，非负整数 |
| `viewTransition` | 为真时每次导航都用 `document.startViewTransition` 包住页面更新 |
| `useTransitions` | 交给 `RouterProvider`，让路由器更新在 React 过渡里应用 |

路径前缀不是引擎选项：`browser` 模式把路由插件的 `base`（例如 `routerPlugin({ base: '/app/' })`）作为 React Router 的 `basename`；`hash` 与 `memory` 模式不用前缀，与内置引擎一致。React Router 的其他工厂选项（`dataStrategy`、`patchRoutesOnNavigation`、`hydrationData`、`getContext`、`future`、`instrumentations`、`basename`）一律拒绝：数据由资源与效果运行，路由表只来自元数据，不做服务端渲染。

## 路由表怎样匹配

每个出口的路由表单独登记，用 React Router 的排序匹配器匹配（表变化时排序一次，之后每次匹配线性扫描）：

| 元数据路由键 | 匹配 |
|---|---|
| `/orders/:id` | React Router 路由 `/orders/:id/*`：出口匹配前缀，嵌套出口匹配剩下的段 |
| `/` | `/*`：没有更具体的路由时匹配 |
| `*` | 什么都没匹配，或者只有 `/` 匹配而还有剩余段时匹配，消费全部剩余段；优先于出口的 `fallback` |

匹配区分大小写，与内置引擎相同。参数里不出现 React Router 的 `*`。`redirect`、`title`、`focus`、`loader`、`action`、`search` 由路由插件处理，不交给库。

## 手写部件能用什么

提供者把部件树作为数据路由器唯一的路由（id `part-root`，路径 `*`）渲染在 `RouterProvider` 里。手写部件可以用：

- 读位置：`useLocation`、`useNavigationType`、`useSearchParams`、`useHref`、`useResolvedPath`、`useMatch`、`matchPath`、`useInRouterContext`；
- 导航：`useNavigate`、`<Link>`、`<NavLink>`、`useLinkClickHandler`、`<Navigate>`、`useSearchParams` 的设置函数；
- 阻止：`useBlocker`（会挡住引擎自己的导航，`proceed()` 后照常经守卫完成）；
- 掩码：`useNavigate` 与 `<Link>` 的 `mask`；
- 工具：`createPath`、`parsePath`、`generatePath`、`resolvePath`、`createSearchParams`、`matchRoutes`。

手写部件发起的导航不是引擎自己的导航。引擎在数据路由器上登记一个阻止器：React Router 自己发起的 `push`、`replace`（`useNavigate`、`<Link>`、`<Navigate>`、`useSearchParams` 的设置函数）在生效前被拦下，下一个微任务里交给路由插件的 `historyMoved(next, { mode, mask })`，`mode` 取 React Router 的导航类型；路由插件询问守卫，放行后按同一方式提交，历史只多一条（`replace` 不多），手写导航带的掩码作为 `mask` 一并交给路由插件，提交时仍显示在地址栏。浏览器前进后退已经生效：引擎先通知监听者，再按 `pop` 交给路由插件，路由插件恢复已提交的位置、询问守卫、放行后再导航。

React Router 一个路由器只认一个阻止器（最后登记的那个）。手写部件用 `useBlocker` 时，在它挂载期间由它决定：库自己发起的导航不再被引擎拦下，而是生效后按 `pop` 交给路由插件，守卫照常询问，但历史会多一条已提交位置的记录；React Router 会在控制台警告同时有两个阻止器。

不能用的：`useParams`、`useMatches` 只看到 provider 路由（参数为 `{ "*": 剩余路径 }`），出口参数请读 `$route.params`；`<Outlet>`、`useOutlet` 没有子路由；`useLoaderData`、`useActionData`、`useFetcher`、`<Form>`、`useSubmit`、`useRevalidator` 没有路由数据（数据走资源，提交走 `router.submit@1`）；`ScrollRestoration` 由路由插件的滚动选项代替；服务端、框架模式与 RSC 的 API 都不适用。完整的逐项导出覆盖表见 `test/coverage.ts`。

## 错误

| 域 | 码 | 场景 |
|---|---|---|
| `part.router.react-router` | `ENGINE_OPTION_INVALID` | 装配选项不是本适配的选项、`mode` 不合法、`memory` 专用选项用在其他模式、`memory` 模式给了 `window`、值的形状不对；`TypeError` |

渲染错误不进 React Router 的错误页：provider 路由的错误边界把错误再抛出，交给部件的边界和宿主 `onError`。

## 限制

- 手写部件的 `useBlocker` 挂载期间，库自己发起的导航按 `pop` 处理（见上文），历史多一条记录。
- 手写导航的掩码不在 `basename` 下时，引擎按站内路径重新加上 `basename`。
