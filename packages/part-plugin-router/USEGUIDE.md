# `@migaia/part-plugin-router` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。本包依赖 `@migaia/part-plugin-react`（出口和链接是 React 组件），`react` 与 `react-dom` 19.x 是 peer 依赖。

## 按场景查找

| 你遇到的问题 | 写法 | 看这一节 |
|---|---|---|
| 不同地址显示不同页面 | `router-outlet@1` 的 `routes` | [路由表](#路由表) |
| 菜单里标出当前页 | `router-link@1` 的 `prefix` | [链接与当前页](#链接与当前页) |
| 页面里要用地址里的订单号 | `router.params` | [读取路径参数和查询参数](#读取路径参数和查询参数) |
| 点击按钮后跳到另一页 | 写 `router.path`、`router.navigate@1` | [在 effect 里导航](#在-effect-里导航) |
| 想要不带 `#` 的地址 | `mode: 'history'` | [两种地址模式](#两种地址模式) |
| 页面里还有子导航 | 嵌套出口 | [嵌套出口](#嵌套出口) |
| 运行中改路由选项 | `host.configure('router', …)` | [运行中修改选项](#运行中修改选项) |

## 安装

路由插件给目录提交 `router-outlet@1`、`router-link@1`、`router` store、`router.navigate@1` effect 和 `router.routes` 规则。往目录提交内容的插件都放在项目里，这样 `partom doctor`、`partom build` 和浏览器里的宿主看到的是同一份目录：

```ts
export default defineProject({
  name: 'site',
  plugins: [routerPlugin(), sitePlugin],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

入口装上 `project.plugin()` 即可，不需要取路由对象、也不需要调用 `attach` 之类的方法。

## 路由表

`routes` 的键是路由模式，值是蓝图 id；`fallback` 是没有匹配时显示的蓝图 id。

```json5
{
  tag: 'router-outlet@1',
  id: 'outlet',
  facets: {
    props: {
      routes: {
        '/': 'home',
        '/orders': 'orders',
        '/orders/new': 'order-create', // 静态段优先：/orders/new 不会被 :id 截走
        '/orders/:id': 'order-detail',
      },
      fallback: 'not-found',
    },
  },
}
```

- 模式以 `/` 开头，每段要么是静态文字（字母、数字和 `._~-`），要么是 `:名称`。
- 匹配按段走一棵前缀树，耗时与路径段数成正比，与路由数量无关。路径比模式长时，取最深的那个能匹配的模式。
- 出口把目标蓝图挂进自己内部的一个新元素里；换页时先卸载旧页面，再挂新页面；同一蓝图、同一组参数不会重复挂载。
- 目标蓝图必须已经装入（由远端快照或 `host.blueprint.load` 装入）。没装入时报告 `ROUTER_TARGET_MISSING`，然后改挂 `fallback`。
- 路由表写成字面量时，规则 `router.routes` 在装载阶段检查它：模式写错（`router.routes.pattern-invalid`）或两个模式只差参数名（`router.routes.pattern-duplicate`）都是 error，蓝图不会装入。路由表是 `$state` 或 `$derive` 绑定时不检查。

## 链接与当前页

```json5
{ tag: 'router-link@1', id: 'orders-link', facets: { props: { to: '/orders', label: '订单', prefix: true } } }
```

链接渲染成 `<a>`。文字依次取子节点、`label`、`to`。当前路径等于 `to` 时写 `aria-current="page"`；加 `prefix: true` 后，`/orders/42` 这样在 `to` 下面的路径也算当前页，适合一级菜单。样式可以直接用 `[aria-current="page"]` 选择器写。

## 读取路径参数和查询参数

匹配成功后，出口把参数写进 `router.params`，例如访问 `/orders/42` 时是 `{ id: '42' }`。查询参数在 `router.query`（`?status=open` 得到 `{ status: 'open' }`），它是只读的，写入会被忽略。

```json5
{ tag: 'order-detail@1', id: 'detail', facets: { props: { params: { $state: 'router.params' } } } }
```

也可以只读其中一项：`router.params.id`、`router.query.status` 直接得到那个值，地址或参数变化时绑定它的属性会跟着更新。

## 在 effect 里导航

写 `router.path` 就是导航，`hash` 模式改 `location.hash`，`history` 模式调用 `pushState`：

```ts
import { defineEffect } from '@migaia/part-host'

const openOrder = defineEffect({
  id: 'orders.open@1',
  run: (event, ctx) => ctx.state.write('router.path', `/orders/${event.itemKey}`)
})
```

插件还带一个现成的 effect `router.navigate@1`：它读取事件 `detail.to`，是字符串时就导航。适合组件事件本身带着目标路径的情况，例如一个菜单组件发出 `select` 事件、`detail` 为 `{ to: '/orders' }`：

```json5
{ tag: 'site-menu@1', id: 'menu', facets: { events: { select: { handler: 'router.navigate@1' } } } }
```

## 两种地址模式

- `hash`（默认）：地址形如 `https://example.com/#/orders/42`。不需要服务器配合，适合静态托管。
- `history`：地址形如 `https://example.com/app/orders/42`，`base` 是前缀（这里是 `/app/`）。服务器要把 `base` 下的所有路径都返回同一个页面，否则刷新会得到 404。

两种模式都监听浏览器的前进、后退（`popstate`、`hashchange`），`router.path` 与 `router.query` 随之更新，读取它们的节点自动重渲。

## 嵌套出口

出口挂进来的蓝图里可以再放一个出口。内层出口只匹配外层用掉之后剩下的路径段：

```json5
// orders 蓝图里
{ tag: 'router-outlet@1', id: 'tabs', facets: { props: { routes: { '/': 'orders-list', '/archived': 'orders-archived' } } } }
```

外层路由表写 `'/orders': 'orders'`，访问 `/orders/archived` 时外层用掉 `orders` 一段、挂 `orders` 蓝图，内层从 `archived` 开始匹配、挂 `orders-archived`。

## 运行中修改选项

```ts
await host.configure('router', { scrollReset: false })
```

`configure` 用合并后的新选项重新生成路由插件并替换旧的。替换后宿主重建全部挂载（挂载句柄不变），出口按当前 `router.path` 重新挂上同一页面；页面里的组件状态会丢失，所以不要把它当作频繁操作。

## 导航与离开守卫

所有导航（`router-link@1`、`router.navigate@1`、Feature `router.navigate(to, { replace?, query? })`、路由重定向、浏览器后退前进）都经同一入口：目标与 `query.next` 必须是站内路径（否则 `NAVIGATE_UNSAFE_PATH`）；先问内置的未保存检查（有未保存来源时打开 `name: 'unsaved'` 的确认对话框，只有确认才放行），再按登记顺序问 `router.addGuard(owner, guard)` 登记的守卫（`owner` 是插件 `onInstall` 收到的凭据，插件卸载后自动撤销）。守卫抛错时取消并报告 `NAVIGATION_GUARD_FAILED`；较新的导航让旧的询问结果作废。后退前进先把地址写回原路径，询问通过后再前往。直接写 `router.path` 也走同一条守卫与未保存确认路径：写入后地址要等守卫放行、导航提交才变。导航成功后清空 `once` 命名空间。

`router.navigate@1` 的参数：

| 参数 | 作用 |
|---|---|
| `to` | 站内路径或分段数组（见下节） |
| `href` | 站外地址，只接受 `http:`/`https:`；`javascript:` 等以 `NAVIGATE_HREF_INVALID` 拒绝 |
| `mode` | `push`（缺省）新增历史；`replace` 替换当前历史；`assign`、`reload` 整页加载，同样先问守卫 |
| `query`、`hash`、`state` | 查询参数、`#` 后片段、历史状态；`state` 经 `$route.state` 读到 |
| `target`、`window` | `target` 不是 `_self` 时在本次点击里同步打开窗口（经 dom 插件），结果是 `{ window }` 句柄；`window` 是窗口特性（`popup`、`width`、`noopener` 等）。没有 dom 插件时报 `NAVIGATE_WINDOW_UNAVAILABLE` |
| `scroll` | `false` 时换页不滚到顶部 |
| `mask` | 地址栏显示的位置（路由遮罩），真实目标存进历史状态 |

导航状态以平台资源 `router.navigation@1` 给出：`{ state: 'idle' | 'loading' | 'submitting', canGoBack }`。导航开始、提交、失败时路由插件把新值直接写进已读过的条目，所以读取方一定能看到 `loading`，不靠失效重读。

```json
{ "tag": "spinner@1", "when": { "$eq": [{ "$resource": "router.navigation@1", "path": "data.state" }, "loading"] } }
```

## 分段目标

`router.navigate@1` 的 `to` 与 `router-link@1` 的 `to` 可以写成片段数组，求值后每段做百分号编码，再以 `/` 连接到前导 `/` 之后：

```ts
{ handler: 'router.navigate@1', args: { to: ['t', { $route: 'params.tenant' }, 'e', { $item: 'id' }] } }
```

某段求值后不是非空字符串时以 `ARGS_INVALID`（`part.router`）拒绝，不导航。

## 路由条目

`routes` 的值可以是蓝图 id，也可以是条目 `{ blueprint?, redirect?, title?, focus? }`（二者恰有一个，`ROUTE_ENTRY_JSON_SCHEMA`，规则 `route.entry`）。`redirect` 以 `replace` 导航；`title` 覆盖页面标题；`focus` 为 `'heading'` 或部件地址，挂载后聚焦。

条目还可以带三个字段：

- `loader: [{ resource, params? }]`：守卫放行后、导航提交前并行预读这些资源。预读失败以来源 `resource` 报告，页面照常挂载，读到的是该资源的错误快照。
- `action: { handler, args? }`：`router.submit@1 { to?, data, method? }` 找目标路径上最内层带 `action` 的条目，运行该效果（参数为 `args` 加 `data`、`method`）；效果返回 `{ redirect, mode? }` 时再导航。没有 `action` 时报 `ROUTE_ACTION_MISSING`。
- `search`：查询参数要满足的 JSON Schema，不满足时以 `ROUTE_SEARCH_INVALID` 拒绝导航，不问守卫。

`loader.params` 与 `action.args` 里的值引用在渲染时不求值（出口的属性 schema 用 `x-part-refs: true` 标出），导航时才按目标位置求值：`$route` 读要去的位置，不是当前位置；出口写在片段里也一样。

```json
"/orders/:id": {
  "blueprint": "order",
  "loader": [{ "resource": "order@1", "params": { "id": { "$route": "params.id" } } }],
  "action": { "handler": "save-order@1", "args": { "id": { "$route": "params.id" } } }
}
```

出口另有三个事件 `route:enter`、`route:stay`（同一路由只换了参数）、`route:leave`，详情是 `{ route, params, path }`；`$route.matched` 是最内层匹配到的路由键。`"*"` 路由在没有匹配时显示，优先于 `fallback`。

## 路由引擎

位置、历史、按出口的匹配与链接地址由路由引擎负责；守卫、未保存确认、`loader`/`action`、标题与焦点仍在路由插件里，三个引擎共用。没有装引擎插件时用内置引擎 `part`。换成 React Router 或 TanStack Router 时装对应的适配包（`@migaia/part-plugin-router-react-router`、`@migaia/part-plugin-router-tanstack`）；自己写引擎用 `defineRouterEngine({ name, create, reactProviders? })`。引擎发现库自己发起的导航（如手写部件的导航钩子）时调用 `context.historyMoved(next, { mode: 'push' | 'replace', mask? })`：路由插件询问守卫，放行后以该方式与掩码调用引擎的 `navigate`；浏览器前进后退报 `{ mode: 'pop' }`。一个宿主至多一个引擎插件（第二个以 part-host 的 `ROUTER_ENGINE_CONFLICT` 拒绝）；`host.replace('part:router-engine', other)` 原位换引擎，进行中的导航以 `false` 结束，守卫保留。

选项 `scrollRestoration`（缺省 `true`；`false` 把 `history.scrollRestoration` 设为 `manual`）与 `preload`（`'intent'` 悬停或聚焦链接时预读、`'render'` 链接渲染时预读、`false` 只在导航时预读）与引擎无关。

## 错误码

source 为 `part.router`：`ROUTER_TARGET_MISSING`（路由匹配到的蓝图没有装入；出口显示 `fallback`）、`NAVIGATE_UNSAFE_PATH`、`NAVIGATION_GUARD_FAILED`、`ARGS_INVALID`、`NAVIGATE_HREF_INVALID`、`NAVIGATE_WINDOW_UNAVAILABLE`、`ROUTE_ACTION_MISSING`、`ROUTE_SEARCH_INVALID`（各自场景见上文）。选项不合法（`mode` 不是 `hash`/`history`，或 `base` 不是字符串）时，宿主在安装时以 part-host 的 `PLUGIN_OPTIONS_INVALID` 拒绝。

## 构建与验证

测试在真实 Chromium 中运行（vitest 浏览器模式）。

```bash
pnpm --filter @migaia/part-plugin-router run fmt
pnpm --filter @migaia/part-plugin-router run lint
pnpm --filter @migaia/part-plugin-router run typecheck
pnpm --filter @migaia/part-plugin-router run test
```
