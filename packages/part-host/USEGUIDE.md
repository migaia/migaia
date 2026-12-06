# `@migaia/part-host` 使用手册

[English](./USEGUIDE.en.md)

包的定位见 [README](./README.md)。宿主不依赖 DOM 或 UI 框架；要渲染时再装 `@migaia/part-plugin-dom` 和一个渲染插件（如 `@migaia/part-plugin-react`）。

## 按场景查找

| 你遇到的问题                                    | API                                          | 看这一节                                  |
| ----------------------------------------------- | -------------------------------------------- | ----------------------------------------- |
| 装载蓝图并拿到问题清单                          | `createPartHost`、`blueprint.load`           | [装载蓝图](#装载蓝图)                     |
| 编辑器改一个字段，不想整棵树重算                | `blueprint.patch`                            | [只重算改动的地址](#只重算改动的地址)     |
| 让所有按钮自动带上团队默认配置                  | `defineEnhancer`                             | [用增强器补默认配置](#用增强器补默认配置) |
| 一个值由其他状态算出                            | `defineDerive`                               | [由状态推导值](#由状态推导值)             |
| 点击后请求接口、写状态                          | `defineEffect`                               | [事件触发副作用](#事件触发副作用)         |
| 列表行里的点击要知道是哪一行                    | `IEffectEvent.itemKey`                       | [列表行事件](#列表行事件)                 |
| 弹层打开时 `aria-expanded` 跟着变               | `behavior.aria.fromState`                    | [由状态派生 aria](#由状态派生-aria)       |
| 列表从接口取数，带加载、空、出错状态            | `defineResource`、`host.resources`           | [数据资源与模型](#数据资源与模型)         |
| 后端接口写成数据表，请求统一由宿主发出          | `defineHttpApi`、`httpApis`                  | [请求层](#请求层接口表拦截器与资源引擎)   |
| 每个请求都要加鉴权头、签名或统一重试            | `defineRequestInterceptor`                   | [请求拦截器](#请求拦截器)                 |
| 换 TanStack Query 或 ahooks 而不改页面元数据    | `defineResourceEngine`、`query` 块           | [资源引擎与读取选项](#资源引擎与读取选项) |
| 顶栏显示“正在加载 N 个请求”、读缓存数据         | `query.fetching@1` 等平台资源                | [平台查询资源](#平台查询资源)             |
| 接口成功后提示、失败时回滚                      | `query:*`、`mutation:*` 事件                 | [请求生命周期事件](#请求生命周期事件)     |
| 列表滚到底加载下一页；数据就绪前挂起渲染        | `mode: 'infinite'`、`'suspense'`             | [读取模式](#读取模式)                     |
| 购物车、会话用自己的 store，界面直接读写它      | `defineStateStore`、`composeStore`           | [接入自己的 store](#接入自己的-store)     |
| 一次点击改同一状态的几处，只通知一次            | `state.patch@1`、`applyStatePatch`           | [切片更新](#切片更新statepatch1)          |
| 让某一步在空闲时、下一帧或让出主线程后才运行    | 步骤的 `schedule`、`defineScheduler`         | [效果调度](#效果调度步骤的-schedule)      |
| 在 effect 里得到地址和状态路径的类型提示        | `IPartTypeRegistry`                          | [生成的类型](#生成的类型)                 |
| 入口怎么写才最短                                | `createPartHost`、`host.ready`、`host.mount` | [入口装配](#入口装配)                     |
| 给插件开放可调选项，并允许在多处配置            | `definePartPluginFactory`                    | [插件工厂与选项](#插件工厂与选项)         |
| 几个插件总是一起装、一起卸                      | `definePluginGroup`                          | [插件组](#插件组)                         |
| 让 CLI 和浏览器看到同一份目录，开发成员不进生产 | `defineProject`                              | [项目定义](#项目定义)                     |
| 等远端版本装好再挂载                            | 插件 `ready`、`host.ready()`                 | [就绪](#就绪)                             |
| 运行中改一个插件的选项                          | `host.configure`、`host.options`             | [运行中修改选项](#运行中修改选项)         |
| 插件要定义一种新的目录条目                      | `kinds`、`extensions`、`catalog.byKind`      | [扩展种类](#扩展种类)                     |
| Feature 的登记方法要确认调用方是哪个插件        | `onInstall` 的 `owner`、`assertOwner`        | [所有者凭证](#所有者凭证)                 |
| 编辑器要列出蓝图、读原文、由地址找蓝图          | `blueprint.list`、`document`、`blueprintOf`  | [读取已装入的蓝图](#读取已装入的蓝图)     |
| 卸载一个插件，依赖它的部件暂时不可用            | `host.unUse`                                 | [插件替换与卸载](#插件替换与卸载)         |

## 入口装配

应用入口只写三步：

```ts
const host = await createPartHost({
  config: { 'part-remote': { env: 'prod' } },
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)],
  onError: (error) => console.error(error)
})
await host.ready()
host.mount(document.getElementById('app'), 'orders-page')
```

- `plugins` 接受三种条目：插件工厂的调用结果（`domPlugin()`）、插件组（`project.plugin()` 返回的就是插件组）和静态插件（`definePartPlugin`）。按顺序安装，组展开成它的成员。
- `config` 是宿主级选项，键是插件名。没有安装的插件的键先被忽略，等这个插件装上时才生效；键指向静态插件时以 `PLUGIN_OPTIONS_INVALID` 拒绝（静态插件没有选项）。
- 入口不取任何插件的 Feature。需要等待的插件自己声明就绪条件，`host.ready()` 统一等待；之后 `host.mount` 就能挂上远端装入的蓝图。

## 装载蓝图

```ts
import { createPartHost, definePart, definePartPlugin } from '@migaia/part-host'

const app = definePartPlugin({ name: 'orders', parts: [definePart({ id: 'button@1' })] })
const host = await createPartHost({ plugins: [app], onError: (error) => console.error(error) })
const { tree, issues } = await host.blueprint.load(blueprint)
if (tree === undefined) console.table(issues)
```

`load` 依次运行 authored 规则、按 tag 执行增强器、运行 resolved 规则。只要有 error 级问题，`tree` 为 `undefined`，`issues` 合并了两个阶段的问题且不重复。规则集是 `@migaia/part-contract/doctor` 的全部内置规则加上插件 `rules`，宿主不提供关闭内置规则的选项。

## 只重算改动的地址

```ts
await host.blueprint.patch('orders', [
  { op: 'replace', path: '/root/children/0/facets/props/label', value: '刷新' }
])
```

`patch` 接收 JSON Patch。宿主只对受影响的地址重新增强，已挂载的渲染器只收到变化的节点。

## 用增强器补默认配置

增强器是按 tag 的纯函数：输入是冻结的配置，返回新配置；修改输入会抛 `ENHANCER_MUTATED_INPUT`。多个增强器用 `after` 排序，成环在安装时抛 `ENHANCER_CYCLE`。`writes` 声明会写入的字段，规则在 authored 阶段把它们视为已提供。

```ts
import { defineEnhancer } from '@migaia/part-host'

const defaultSize = defineEnhancer({
  id: 'orders.default-size@1',
  targets: ['button'],
  writes: ['props.size'],
  transform: (config) => ({ ...config, props: { size: 'sm', ...config.props } })
})
```

## 由状态推导值

推导是只由参数算出值的纯计算。它读不到状态：要用的状态、路由、资源快照或其他推导，都写在引用处的 `args` 里，由读取处求值（读取处因此跟踪这些来源）。`compute(args, { features, signal })` 的 `features` 来自 `deps` 声明的 Feature。

```ts
import { defineDerive } from '@migaia/part-host'

const total = defineDerive({
  id: 'orders.total@1',
  compute: (args: { rows?: { amount: number }[] }) =>
    (args.rows ?? []).reduce((sum, row) => sum + row.amount, 0)
})

// 绑定：{ $derive: 'orders.total@1', args: { rows: { $state: 'page.rows' } } }
```

- **缓存：** 结果按求值后的参数记忆（每个推导最多 256 个参数组合，超出时丢弃最早的）。`cache: { key: ['a'] }` 只按列出的参数记忆，`cache: { ttl: 毫秒 }` 读取时发现过期就重算，`cache: false` 每次读取都计算，并在读取处的跟踪里运行，适合读 Feature 的推导（例如 `part.forms.dirty@1`）。
- **异步：** 返回 Promise 的推导必须声明 `async: true`，否则抛 `DERIVE_ASYNC_UNDECLARED`。界面绑定读到与资源相同的快照 `{ status, data, error }`，`path` 在快照上取（`path: 'data.total'`）；参数变化、条目被丢弃、定义换代或宿主关闭时 `signal` 中止，晚到结果被丢弃。订阅 `args` 与 `then` 步骤里读异步推导会等待完成并取 `data`，失败进入订阅的 `catch`，`$error` 是原错误。
- **参数检查：** `args` 写了 Standard Schema 时，求值后的参数不符抛 `DERIVE_ARGS_INVALID`，问题在 `detail.issues`。

## 事件触发副作用

蓝图里的事件订阅指向一个 effect。同一 effect 按到达顺序串行执行；`ctx.dispatch` 只入队，不会在当前 effect 内重入。effect 抛错时宿主经 `onError` 报告一次（`EFFECT_FAILED`，原错误在 `cause`）。effect 需要的服务用 `deps` 声明为 PH Feature 引用，运行时从 `ctx.features` 取得。

```ts
import { defineEffect } from '@migaia/part-host'

const reload = defineEffect({
  id: 'reload@1',
  deps: { api: apiPlugin.getFeature('api') },
  run: async (_event, ctx) => ctx.state.write('page.rows', await ctx.features.api.listOrders())
})
```

## 列表行事件

模板宿主用 `template: { itemKey, items, node }` 声明重复的子树。行内节点的地址是 `<模板节点地址>@item:<行键>`。`host.dispatch` 收到这种地址时，用模板节点上的订阅，并把行键交给 effect：

```ts
const remove = defineEffect({
  id: 'remove-row@1',
  run: (event, ctx) => {
    const rows = ctx.state.read('page.rows') as { id: string }[]
    ctx.state.write(
      'page.rows',
      rows.filter((row) => row.id !== event.itemKey)
    )
  }
})
```

DOM 插件在模板宿主元素上只挂一个委托监听，不随行数增加。

## 由状态派生 aria

part 在 `behavior.aria` 里写 `{ fromState: '状态名' }`。宿主把它解析成状态路径，放在解析节点的 `ariaStates` 上：蓝图里该状态名的 prop 是 `{ $state }` 绑定时用绑定路径，否则用 `part.<地址>.<状态名>` 并以字面量（或 `false`）作初值。渲染器追踪读取这些路径，状态变化时只更新对应的 `aria-*` 属性。

```ts
definePart({
  id: 'disclosure@1',
  behavior: { states: { names: ['expanded'] }, aria: { expanded: { fromState: 'expanded' } } }
})
```

## 自定义修饰符与片段

`defineModifier` 定义事件修饰符，由 DOM 插件在监听函数里按订阅顺序执行：

```ts
const confirm = defineModifier({
  id: 'confirm@1',
  eventKinds: ['dom'],
  placement: false,
  create: () => ({
    handle: (event, next) => {
      if (window.confirm('确定？')) next()
    }
  })
})
```

`handle(event, next, element)` 不调用 `next` 即拦下事件；`next` 每个事件只生效一次，可以晚一些调用（例如防抖）；`next(detail)` 替换 effect 收到的 detail。`placement: true` 的修饰符必须提供 `place(element, args)` 决定监听位置，两者不一致时抛 `MODIFIER_PLACEMENT_MISMATCH`。带 `args` schema 的修饰符在装载时校验参数，失败记为 `event.modifier-args` 问题。

`defineFragment` 定义可复用的蓝图片段：

```ts
const card = defineFragment({
  id: 'card@1',
  args: z.object({ title: z.string() }),
  slots: ['body'],
  node: {
    tag: 'box@1',
    children: [
      { tag: 'text@1', id: 'heading', facets: { props: { text: { $prop: 'title' } } } },
      { $slot: 'body' }
    ]
  }
})
```

蓝图里 `tag: 'card@1'` 的节点就是使用点，`facets.props` 是参数，`facets.slots` 填插槽。装载时先展开片段，再校验参数（失败记为 `fragment.args` 问题），然后运行规则和增强。补丁落在使用点上时，只重算这个使用点展开出的节点；替换片段定义时，只重算用到它的使用点。片段成环、过深或过大时 `load` 直接抛错。

两者都经 `definePartPlugin({ modifiers, fragments })` 登记，冲突与替换规则与 part 相同。

## 数据资源与模型

`defineResource` 声明一个数据资源：参数与结果的 schema、依赖的 Feature（`deps`）、加载函数 `load(params, { features, signal })`，以及可选的缓存键 `key`、额外失效标签 `tags`、空结果判断 `isEmpty`、分页 `paging` 和命令 `commands`。资源经 `definePartPlugin({ resources: [...] })` 登记。

```ts
const orders = defineResource({
  id: 'orders@1',
  params: z.object({ status: z.string() }),
  deps: { http: httpPlugin.getFeature('http') },
  load: (params, { features, signal }) =>
    features.http.request({ path: '/orders', query: params, signal }),
  commands: {
    create: {
      args: z.object({ customer: z.string().min(1) }),
      run: (args, { features }) =>
        features.http.request({ method: 'POST', path: '/orders', body: args })
    }
  }
})
```

每个宿主有一份资源仓库（`host.resources`，effect 里是 `ctx.resources`）。同一资源加同一组参数是一个缓存条目：第一次被观察时开始加载（`loading`），成功后是 `ready` 或 `empty`，失败是 `error` 且保留上一次的数据；刷新时状态不变、`refreshing` 为 `true`，被取代的加载会被中止，迟到的结果被丢弃。`watch(binding)` 观察一个 `{ $resource, params }` 绑定：参数里的 `$state` 变化时自动换到新条目，新条目首次加载期间继续显示旧数据；`read()` 没有副作用，可以在渲染时调用；用完调用 `release()`。命令 `run(id, command, args)` 成功后按标签（默认是资源名）刷新相关条目；`invalidate(tags)` 手动失效。提供资源的插件被替换、挂起或卸载时，相关条目作废，观察会自动重新订阅，资源不存在时快照为 `RESOURCE_UNKNOWN` 的出错状态。

`definePartPlugin({ models: [...] })` 登记 `defineModel` 定义的模型；`host.models.validate(id, value)`（effect 里是 `ctx.models`）用模型的 schema 校验，返回 `ok` 与按字段路径的问题列表。`host.state.seed(path, value)` 只在该路径从未被写过时写入，适合初始状态。

## 请求层：接口表、拦截器与资源引擎

页面里的请求是元数据：接口写成 `http-api` 数据表，读操作变成资源、写操作变成效果，真正发请求的是宿主装配的传输（浏览器里是 `@migaia/part-plugin-dom` 的 `httpFetchPlugin()`）。宿主本身不调用 `fetch`。

```ts
const ordersApi = defineHttpApi({
  kind: 'http-api',
  id: 'orders@1',
  baseUrl: 'https://api.example.com',
  operations: {
    list: {
      kind: 'read',
      method: 'GET',
      path: '/orders',
      params: { query: ['status'] },
      args: { type: 'object', properties: { status: { type: 'string' } } },
      tags: ['orders']
    },
    create: {
      kind: 'write',
      method: 'POST',
      path: '/orders',
      params: { body: 'json' },
      args: { type: 'object', properties: { body: { type: 'object' } } },
      invalidates: ['orders']
    }
  }
})

definePartPlugin({ name: 'orders', httpApis: [ordersApi] })
```

- 读操作 `list` 生成资源 `orders.list@1`，写操作 `create` 生成效果 `orders.create@1`；写成功后按 `invalidates` 失效，链的下一步等重新读取结束才运行。
- 路径占位、查询参数和头按 `params` 从参数里取；`headers`、`query` 里可以用 `$request`（方法、路径、`bodyText` 等）交给推导算签名。
- 没装传输时请求以 `HTTP_TRANSPORT_MISSING` 失败，之后再装传输即可恢复；非 2xx 是 `HTTP_REQUEST_FAILED`（带 `status`），结果不符 `result` 是 `HTTP_RESULT_INVALID`。

### 请求拦截器

拦截器只能在应用装配时经插件体 `interceptors` 登记（`remote:*` 插件带拦截器安装失败，码 `INTERCEPTOR_FORBIDDEN`）。阶段固定为 `prepare → auth → sign → observe`，同阶段按安装顺序；响应按相反顺序经过。物料和页面只能通过操作的 `meta` 影响拦截器。

```ts
const auth = defineRequestInterceptor({
  id: 'auth@1',
  stage: 'auth',
  deps: { session: sessionPlugin.getFeature('session') },
  onRequest: (request, { features, meta }) =>
    (meta as { skipAuth?: boolean } | undefined)?.skipAuth
      ? request
      : { ...request, headers: { ...request.headers, authorization: features.session.token() } },
  onError: async (error, request, { retry, features }) => {
    await features.session.refresh()
    return retry(request) // 每个原始请求最多重试 3 次，之后是 REQUEST_RETRY_EXHAUSTED
  }
})
```

### 资源引擎与读取选项

`host.resources` 的所有读写都经资源引擎。默认是内置引擎；装一个 `defineResourceEngine({ name, create })` 插件（例如 TanStack Query、ahooks 适配包）就整体替换它，已在运行的绑定迁到新引擎，旧缓存不迁移。一个宿主同时只能有一个非内置引擎，两个是 `RESOURCE_ENGINE_CONFLICT`。

资源与绑定可以带 `query` 块（`http-api` 读操作上写作 `engine`，生成的资源像 `defineResource` 的 `query` 块一样带上它；绑定自己的块按字段覆盖它），核心字段对所有引擎含义相同：`staleTime`、`gcTime`、`retry`、`retryDelay`、`enabled`、`manual`、`pollInterval`、`pollInBackground`、`refetchOnMount`、`refetchOnFocus`、`refetchOnReconnect`、`keepPrevious`、`placeholder`、`initial`、`select`、`debounce`、`throttle`、`loadingDelay`、`mode`。库独有的选项放在引擎命名空间（`query.tanstack`、`query.ahooks`），当前引擎不读的命名空间不起作用。选项里的函数一律写成 `{ $derive, args }`，`args` 里用 `$value`（库传给回调的第一个参数）与 `$values`（全部参数）。焦点、联网、页面可见这类选项读 dom 插件提供的 `part.environment` 服务，没有它时这些选项不起作用并报告一次诊断。

平台效果 `query.invalidate@1`、`query.refetch@1`、`query.set-data@1`、`query.fetch-next@1`、`request.run@1` 等（共 19 个）在任何引擎上同名同参，过滤器写 `{ resource, params, exact, tags, type, stale, fetchStatus, predicate }`。

### 读取模式

绑定的 `query.mode` 决定读取方式：

- `default`：普通读取。
- `suspense`：数据就绪前由渲染器挂起。宿主一侧提供两个接口：`host.resources.modeOf(binding)` 在渲染时同步给出模式（绑定的 `mode`，否则资源定义的，否则 `default`），不开始读取；`host.resources.watch(binding)` 返回的观察带 `mode` 与 `settled()`——快照是 `loading` 时 `settled()` 返回同一个 promise，直到它以第一个非 `loading` 快照完成，否则立即以当前快照完成。观察被释放后，未完成的 promise 不再完成。观察的 `reset()` 经当前引擎重置该绑定此刻指向的那一个条目（等于只对这个条目派发 `query.reset@1`：丢掉数据与错误并重新读取），在这次读取结束后完成；part-plugin-react 的 `suspense@1` 写了 `resetOnRetry` 时，错误后备内容的重试就调用它。
- `infinite`：资源有游标分页（`http-api` 操作的 `paging` 或描述 `meta['part.paging']`：`{ param, initial, next: { $derive } }`）时按页读取，数据是 `{ pages, pageParams }`；`query.fetch-next@1` 用 `next` 推导（`$value` 是最后一页）算出下一页的参数，结果为 `null` 或 `undefined` 时 `hasNext` 为 `false`，不再读取。写了 `previous` 推导（`$value` 是第一页）时，`query.fetch-previous@1` 把前一页放到开头，`hasPrevious` 表示是否还有前一页。条目的模式由第一个观察它的绑定决定。

### 平台查询资源

平台插件登记 7 个资源，像普通资源一样绑定，但宿主直接从当前引擎算出，不会开始任何读取：

| 资源                     | 参数                                                  | 数据                                                                  |
| ------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------- |
| `query.fetching@1`       | `{ filter? }`                                         | 正在读取的条目数                                                      |
| `query.mutating@1`       | `{ filter?: { mutation, exact, status, predicate } }` | 进行中的写操作数                                                      |
| `query.mutation-state@1` | `{ filter?, select? }`                                | 写操作状态列表，有 `select` 推导时逐项转换                            |
| `query.data@1`           | `{ target }` 或 `{ filter }`                          | 某条目的缓存数据；用过滤器时是 `{ resource, params, key, data }` 列表 |
| `query.state@1`          | `{ target }`                                          | 某条目的完整快照（没有缓存时是 `idle`）                               |
| `query.restoring@1`      | 无                                                    | 引擎是否在恢复持久化缓存                                              |
| `query.combine@1`        | `{ resources: [{ resource, params }], combine? }`     | 合并读取：全部就绪后把快照列表交给 `combine` 推导                     |

```json
{
  "$resource": "query.fetching@1",
  "params": { "filter": { "resource": "orders.list@1" } },
  "path": "data"
}
```

这些参数按原样读取（其中的 `$derive` 是回调，不在绑定时求值）。每个生命周期事件和每次平台查询效果之后，读取它们的地方都会重算。

### 请求生命周期事件

读与写会发出事件：`request:before`、`query:success`、`query:error`、`query:settled`、`request:finally`（读），`mutation:mutate`、`mutation:success`、`mutation:error`、`mutation:settled`（写），以及 `request:deps-change`。平台插件登记 `event-source` 种类和这些事件的事件源（id 如 `query.success@1`），所以不装 dom 插件也能通过校验。蓝图在任意节点的 `events` 下订阅，用 `filter` 收窄到某个目标：

```json
{
  "events": {
    "mutation:success": {
      "filter": { "target": "orders.create@1" },
      "handler": "toast.show@1",
      "args": { "text": "已创建" }
    }
  }
}
```

事件细节是 `{ target, key?, params?, data?, error?, variables? }`，`target` 是资源 id 或写操作 id（资源命令是 `<资源 id>#<命令>`）。事件在微任务里派发给当时已装入的所有订阅，一个订阅失败只报告，不影响其他订阅。适配引擎经创建时拿到的 `context.emit(event, target, detail)` 发出，投递方式相同。

### 渲染器的根提供者

插件体字段 `reactProviders`（`{ id, order, component }`）由宿主按插件代保存，渲染器经核心 Feature `partCorePlugin.getFeature('reactProviders')` 读取：`list()` 给出已安装、可用的每一代的提供者，带 `plugin` 与 `remote`（`remote:*` 插件为 `true`，渲染器应拒绝）；插件被卸载、替换时撤回，被挂起时不列出；`subscribe(listener)` 在这些变化后通知，挂载根据此重新包裹。

## 接入自己的 store

状态路径的第一段是命名空间。`page`、`section`、`part` 由宿主自带的默认 store 保存；其他命名空间由插件登记的 store 提供，值始终留在你的 store 里，宿主只为被读过的路径保留缓存和 reactive 版本号，用来通知绑定、推导和资源参数。

```ts
import { createPartHost, definePartPlugin, defineStateStore } from '@migaia/part-host'

const items = new Map<string, unknown>([['items', []]])
const cart = defineStateStore<Map<string, unknown>>({
  namespace: 'cart',
  source: 'context',
  create: () => items,
  get: (map, key) => map.get(key),
  set: (map, key, value) => {
    map.set(key, value)
    if (key === 'items') {
      map.set('count', (value as unknown[]).length)
      return ['count']
    }
  }
})
const host = await createPartHost({ plugins: [definePartPlugin({ name: 'cart', stores: [cart] })] })
host.state.write('cart.items', ['a'])
host.state.read('cart.count') // 1：`set` 返回了 count，写入当下就比较并更新
```

- **来源分类：** `source` 必填，取 `context`（页面或应用共享的状态，效果写入要有 `state` 授权）或 `signals`（属于单个部件实例的状态，只由该部件自己的效果写，路径为 `<命名空间>.<部件地址>`）。内置的 `page`、`section` 是 `context`，`part` 是 `signals`；`$prop`、`$item` 属于只读的 `props`，`$resource` 属于只读的 `resource`，`$route` 属于 `context`。写错时 `defineStateStore` 抛 `STATE_STORE_INVALID`（TypeError）；分类出现在描述清单（`host.catalog.view().stores()`）与 `partom doctor --json` 的 `stores` 里，规则 `state.source-write` 检查元数据里的写入。
- **key：** store 收到的 key 不带命名空间（`cart.items.0` 的 key 是 `items.0`）。key 之间的关系由 store 自己说明：`set` 返回受这次写入影响的其他 key。
- **引用契约：** 值变了，`get` 必须返回新引用；值没变，应返回同一个引用。原地修改值的 store（mobx 式）要在 `get` 里返回副本或快照；每次都返回新副本的 store 要提供结构比较的 `equals`，否则每次比较都判为变化。
- **绕过宿主的写入：** 提供 `subscribe(handle, listener)` 时，宿主在 `create` 后立即订阅；`listener(keys)` 只比较这些 key，`listener()` 比较全部被读过的 key。也可以在 `create(ctx)` 里保存 `ctx.invalidate`，外部改完后调用。两者都没有时，外部写入不会显示。同一微任务内的多次通知合并为一次比较。
- **相等判断：** 先 `Object.is`，不同才调用比较器；`equalsBy` 按 key 前缀选比较器，最长前缀优先。比较器必须同步；抛错或返回 Promise 时报 `STATE_EQUALS_FAILED` 并按“已变化”处理。相等时保留旧值。
- **默认 store 的比较：** 插件以 `stores: [defaultStateStore({ equals, equalsBy })]` 为 `page`、`section`、`part` 设置比较器（`equalsBy` 的键是完整路径前缀，如 `page.form`）；一个宿主只允许一个插件这样做。
- **异步：** `create`、`get`、`set`、`has`、`dispose` 都可以返回 Promise。`ctx.state.status(path)` 与核心 Feature `state` 的 `status(path)` 给出 `idle`/`loading`/`ready`/`error` 与 `refreshing`；`ctx.state.load(path)` 等待调用之后的第一次读取。读取或写入失败分别报 `STATE_STORE_READ_FAILED`、`STATE_STORE_WRITE_FAILED`，缓存保留旧值。
- **中间件：** `composeStore(store, m1, m2)` 按 m1 → m2 → store 调用；中间件只返回它覆盖的函数和自己的 `dispose`，释放顺序为 m1、m2、store。
- **句柄：** 效果的 ctx 上没有句柄。需要句柄的本地插件在 `deps` 里引用 `partCorePlugin.getFeature('stateStores')`，调用 `handle(namespace)`。
- **未登记的命名空间：** 显式读写抛 `STATE_NAMESPACE_UNKNOWN`；渲染、derive 和资源参数读到 `undefined`，每段未登记期间只报告一次。

## 切片更新：`state.patch@1`

一次点击常常要改同一份状态的好几处：把某件商品的数量加一、删掉数量为零的、把它挪到最前、标记摘要已改。逐个写 `part.set-state@1` 会通知读取方好几次，中间失败还会留下改了一半的状态。平台效果 `state.patch@1` 把这些改动写成一个有序的操作列表，作为一次事务提交：

```json
{
  "on": {
    "click": {
      "handler": "state.patch@1",
      "args": {
        "ops": [
          {
            "op": "set",
            "path": "page.cart.items",
            "match": { "key": "id", "value": { "$event": "id" } },
            "at": "qty",
            "update": { "derive": "cart.increment@1", "args": { "step": 1 } }
          },
          { "op": "remove", "path": "page.cart.items", "match": { "key": "qty", "value": 0 } },
          { "op": "merge", "path": "page.cart.summary", "value": { "dirty": true } }
        ]
      }
    }
  }
}
```

- **五种操作：** `set`（写 `value`，或写 `update` 推导算出的值）、`merge`（浅合并一个对象，目标不存在时按 `{}`）、`remove`（删键，或删掉定位到的数组元素；不存在时什么都不做）、`insert`（插入数组，`before`/`after`/`index` 指定位置，缺省追加）、`move`（把 `from` 定位的元素移到 `to`）。
- **定位数组元素：** `match: { key, value }` 按元素的一个顶层字段找元素，不依赖下标；`at` 是元素内部的子路径。也可以写 `index`，但同一补丁里一个数组插入、删除或移动过元素之后，再按下标定位会被拒绝（规则 `state.patch-index-after-structural`，运行时 `STATE_PATCH_INVALID`、`reason: 'index-after-structural'`）：改动后的位置要逐个数才能求出，会让一次补丁的工作量随数组长度成倍增长。
- **按旧值算新值：** `set` 的 `update: { derive, args }` 调用一个同步推导，参数是 `args` 加上保留参数 `previous`（目标在草稿里的当前值，已含前面操作的结果）。推导必须是同步的（规则 `state.patch-update-sync`）；抛出时报 `STATE_PATCH_FAILED`，原错误在 `cause`。
- **何时求值：** 链运行到这一步时一次求值所有值引用，之后应用操作时不再读 `$state`；后一个操作看不到前一个操作写的值，除非经 `update` 的 `previous`。
- **事务：** 所有操作先作用在草稿上，全部成功后只写一次（目标路径的最近公共祖先），读取方只被通知一次；任一操作失败就什么都不写，错误的 `detail.op` 是该操作的位置。没有实际改动时不写、不通知。效果结果是 `{ changed }`，下一步经 `$previous.changed` 读取。
- **一个补丁一个命名空间：** `page`、`section` 写进宿主的缺省 store；`part` 经部件状态后端提交保留 action `patch`（自定义 reducer 收不到它）；外部 store 先读当前值（`get` 是异步的就先等），再调用一次 `set`，`set` 拒绝时报 `STATE_PATCH_FAILED`。`context` 类命名空间与 `set-state` 用同一套授权，规则 `state.source-write` 同样检查补丁路径。
- **结构共享：** 改了的路径上的容器各复制一次，其余子树保持原来的引用，所以只读兄弟节点的绑定不会重新计算。纯函数 `applyStatePatch(base, ops, options)` 是唯一的实现，缺省 store、缺省后端与 React 后端都调用它；单路径写入同样经它复制，写数组下标路径后数组仍是数组，写入 `undefined` 删掉该元素。

**外部 store 的动作。** 领域逻辑留在代码里：`defineStateStore` 的 `actions` 里每个动作都登记为效果 `store.<命名空间>.<动作名>@1`，元数据像调用其他效果一样调用它。动作的 `args` schema 不符报 `STATE_STORE_ACTION_INVALID`（TypeError），`run` 抛出报 `STATE_STORE_ACTION_FAILED`（进入订阅的 `catch`）；`run` 收到的 `signal` 在链中止或 store 被替换时中止。

## 效果调度：步骤的 `schedule`

链的每一步（处理器、`then` 步骤、`catch` 步骤）可以写 `schedule`，决定这一步什么时候开始。宿主先等到这个时机，再求值这一步的 `when` 与 `args`，所以读到的 `$state` 是等待之后的值。

| 写法                                                        | 什么时候开始                                                           |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| `"sync"`（缺省）                                            | 立即，不经过调度服务，行为与不写相同                                   |
| `"microtask"`                                               | 当前同步代码之后                                                       |
| `{ "mode": "task", "priority": "background", "delay": 50 }` | 作为按优先级排队的任务；`priority` 缺省 `user-visible`，`delay` 缺省 0 |
| `"frame"`                                                   | 下一帧之前                                                             |
| `{ "mode": "idle", "timeout": 2000 }`                       | 浏览器空闲时，最迟 `timeout` 毫秒                                      |
| `"yield"`                                                   | 先把主线程让出一次                                                     |

- **取消：** 等待带着链的 signal；宿主换代、蓝图卸载、`restart` 重新触发时已排队的步骤不再运行，链以原样的 `AbortError` 结束，不进 `catch`。
- **调度服务：** 宿主只定义接口 `IPartScheduler`（插件名 `part:scheduler`）。缺省实现不依赖浏览器：`microtask` 用 `queueMicrotask`，其余用 `setTimeout`，`frame`、`idle`、`yield` 与 `task` 的优先级都是退回做法，每个宿主每种（模式，退回做法）报告一次 `SCHEDULE_FALLBACK`（只报告，不改变结果）。`@migaia/part-plugin-dom` 缺省装上浏览器实现；`defineScheduler` 定义自己的实现，两个同时装报 `SCHEDULER_CONFLICT`，`host.replace(SCHEDULER_PLUGIN, other)` 更换时旧实现上已开始的等待照常完成。
- **长补丁让出：** 浏览器实现在页面可见时给内置长循环 5 ms 的预算（`YIELD_BUDGET_MS`）：`state.patch@1` 写 `page`、`section` 时每 32 个操作看一次时钟，超出预算就让出一次。让出期间链被中止则什么都不写；别处改了同一处状态，就在新值上重新应用一遍再写，不覆盖别人的写入。缺省实现、外部 store 和 `part` 补丁不让出。
- **与 `transition` 分开：** `transition` 管 `part` 写入以什么优先级渲染，`schedule` 管每一步何时开始；带 `transition` 的链里等待的时间也算在链内，`pending` 一直为 `true`。
- **约束：** `schedule` 只接受字面量（规则 `schedule.literal`、`schedule.options`）；`sync: true` 的订阅的处理器步骤不能推迟（`schedule.sync-effect`）；打开新窗口的步骤不能推迟（`navigate.window-first`、`navigate.window-queue`），否则浏览器会因用户激活过期而拦截弹窗。
- **代码里直接用原生 API：** 自定义效果从 `event.signal` 取得链的 signal，可以直接调用 `scheduler.postTask`、`scheduler.yield`、`requestIdleCallback` 并把 signal 传进去；宿主不包装这些 API。

## 生成的类型

`partom types` 生成的 `.d.ts` 会填充 `IPartTypeRegistry`。之后 `ctx.state.read(path)`、`ctx.dispatch(address, event, detail)`、`ctx.part(address).dispatch(...)` 与 `host.resources` 的方法都会检查地址、状态路径、事件 `detail` 和资源参数；没有生成文件时，这些参数都是普通字符串和 `unknown`。

## 插件替换与卸载

- `host.use(plugin)` 安装插件；它提供的部件、规则和实现进入目录。
- `host.replace(name, next)` 用新一代插件替换同名插件，`next` 可以是静态插件或工厂调用结果；依赖它的插件由 plugin-host 重启。替换提供渲染器、部件实现，或用凭证登记过运行时实现的插件后，宿主重建全部挂载，`host.mount` 返回的句柄不变。
- `host.unUse(name)` 卸载插件；`name` 是插件组的名字时，按安装的逆序卸载它的全部成员。卸载工厂插件时，它在运行中累积的选项补丁一并丢弃。被挂起的依赖插件，其目录条目标记为不可用；结果里的 `errors` 也经 `onError` 报告。
- `host.dispose()` 幂等，返回 plugin-host 的释放结果；之后的调用抛 `HOST_DISPOSED`。

## 插件工厂与选项

需要选项的插件用 `definePartPluginFactory` 定义：

```ts
import {
  defineEffect,
  definePart,
  definePartPluginFactory,
  type IPartPluginBody
} from '@migaia/part-host'

/** Notice 插件的选项。 */
type INoticeOptions = { readonly durationMs: number; readonly position: 'top' | 'bottom' }

const noticePart = definePart({ id: 'notice@1' })

/** 由合并后的选项生成插件内容。选项只改变行为，提交的部件与选项无关。 */
function noticeBody(options: INoticeOptions): IPartPluginBody {
  return {
    parts: [noticePart],
    effects: [
      defineEffect({
        id: 'notice.show@1',
        run: (event, ctx) =>
          ctx.state.write('page.notice', {
            text: event.detail,
            position: options.position,
            until: Date.now() + options.durationMs
          })
      })
    ]
  }
}

export const noticePlugin = definePartPluginFactory<'notice', INoticeOptions>({
  name: 'notice',
  defaults: { durationMs: 3000, position: 'top' },
  setup: noticeBody
})
```

- 调用 `noticePlugin({...})` 只记下参数，返回一个安装请求；宿主安装时才合并选项、用 `schema`（可选，Standard Schema）校验，再调用 `setup(options)` 生成插件。校验不通过时以 `PLUGIN_OPTIONS_INVALID` 拒绝，问题列表在 `cause` 上，什么也不安装。必填项由 `schema` 检查。
- `setup` 返回的内容与 `definePartPlugin` 的参数相同（不含 `name`）。选项只应改变已有内容的行为，不应决定提交哪些部件或定义；这样无论选项写在哪一层，CLI 与浏览器看到的目录都一样。
- `noticePlugin.getFeature<INoticeApi>('notice')` 引用这个插件的 Feature，供其他插件声明依赖。引用按插件名解析，所以总是指向当前安装的那一代。
- 参数类型是选项的深层可选形式：对象按键可选，数组和函数整体可选。

一个插件的生效选项由这些层按顺序合并，后者覆盖前者：

1. 工厂的 `defaults`；
2. 宿主级 `createPartHost({ config: { <插件名>: … } })`；
3. 工厂参数 `noticePlugin({ … })`；
4. 插件组参数，例如 `project.plugin({ <插件名>: … })`；
5. 运行中的 `host.configure(<插件名>, patch)`。

普通对象按键递归合并；数组、函数、类实例、DOM 对象整个替换；某层写 `undefined` 表示这一层不设置。合并的耗时与各层键的总数成正比。同样的合并函数导出为 `resolvePluginOptions(layers)`。

```ts
const project = defineProject({ name: 'site', plugins: [noticePlugin({ durationMs: 5000 })] })
const host = await createPartHost({
  config: { notice: { durationMs: 2000, position: 'bottom' } },
  plugins: [project.plugin({ notice: { durationMs: 8000 } })]
})
host.options('notice') // { durationMs: 8000, position: 'bottom' }
```

`host.options(name)` 返回工厂插件当前的生效选项，静态插件或未安装的名字返回 `undefined`。

## 插件组

插件组是一组一起安装、一起卸载的插件，它本身不是插件：

```ts
import { definePluginGroup } from '@migaia/part-host'

const analytics = definePluginGroup({
  name: 'analytics',
  members: [trackerPlugin(), consentPlugin()],
  params: { tracker: { sampleRate: 0.1 } } // 按成员插件名给出参数，位于成员自己的参数之上
})
await host.use(analytics)
await host.unUse('analytics') // 按安装的逆序卸载 consent、tracker
```

- 组的名字不能与已安装的插件或组同名，否则以 `PLUGIN_GROUP_CONFLICT` 拒绝，一个成员也不装。
- `params` 的键指向静态成员时以 `PLUGIN_OPTIONS_INVALID` 拒绝。
- 单独卸载一个成员时，它从组里移除；成员全部卸载后组也随之消失。

## 项目定义

`defineProject` 把项目往目录提交内容的插件集中在一处，客户端入口和 partom CLI 读同一个定义，所以两边看到的目录一致：

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import type { IPartomSettings } from '@migaia/partom-cli'

export default defineProject({
  name: 'site',
  plugins: [
    layoutsPlugin(),
    routerPlugin(),
    httpPlugin({ baseUrl: '/api/' }),
    apiPlugin(),
    sitePlugin
  ],
  dev: [studioPlugin()],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] } satisfies IPartomSettings
})
```

- `plugins`：按安装顺序列出往目录提交部件、定义、规则、资源、模型或 store 的插件。dom、react 这类渲染插件和 remote 插件不提交目录内容，写在入口里。
- `dev`：只在开发与演示环境安装的成员，例如站内编辑器，以及依赖它的面板插件。
- `partom`：CLI 设置，part-host 原样保存，不读取。
- `project.plugin(params?, { dev? })` 返回名为项目名的插件组。`params` 按成员插件名给出参数，位于成员自己的工厂参数和宿主级配置之上；键不是某个工厂成员的名字时立即抛出 `PROJECT_PARAMS_UNKNOWN`。`{ dev: true }` 时在 `plugins` 之后再装 `dev` 成员。
- 参数有类型：`project.plugin({ router: { mode: 'history' } })` 中的 `router` 只能是工厂成员的名字，值是该成员选项的深层可选形式。

## 就绪

插件在定义里用 `ready(features, signal)` 声明就绪条件；它在 `onInstall` 之后调用一次，返回的 Promise 完成就表示这一代插件就绪。不写 `ready` 的插件装好即就绪。

```ts
definePartPlugin({
  name: 'session',
  features: { session: defineFeature(() => new SessionClient()) },
  ready: (features) => (features.session as SessionClient).restore()
})
```

- `host.ready({ timeoutMs? })` 等待调用时已安装的每个插件就绪。等待期间某个插件被替换时，改为等新的一代；被卸载的插件不再等待。
- 某个插件的 `ready` 失败时，宿主经 `onError` 报告一次 `PLUGIN_READY_FAILED`（原错误在 `cause`）；`host.ready()` 以 `HOST_NOT_READY` 拒绝，它是一个 `AggregateError`，`errors` 按安装顺序放着原始的失败。
- 给了 `timeoutMs` 且时间到时还有插件没就绪，`host.ready()` 以 `HOST_READY_TIMEOUT` 拒绝，消息里列出还在等待的插件；这些插件的就绪过程在后台继续。
- `host.readiness()` 按安装顺序返回每个插件当前一代的状态：`{ name, status: 'pending' | 'ready' | 'failed' }`。

## 运行中修改选项

```ts
await host.configure('notice', { position: 'top' })
```

`configure` 把补丁合并进这个插件的运行时层（多次调用会累积），用合并后的选项重新调用 `setup`，再替换旧的一代。依赖它的插件按 plugin-host 的规则重启；替换的是提供渲染器、部件实现或登记过运行时实现的插件时，宿主重建全部挂载，挂载句柄不变。新选项校验失败时旧的一代和旧选项保持不变。对静态插件或未安装的名字调用时以 `PLUGIN_OPTIONS_INVALID` 拒绝。

重启与重建挂载会丢掉组件状态，所以 `configure` 适合低频的设置变化，不适合每秒都变的数据；那类数据应放在状态里。

## 扩展种类

插件可以声明一种新的定义种类，再让自己或其他插件提交这种定义。平台插件就是这样声明 `event-source` 的（dom 插件只提交 DOM 事件源），dom 插件这样声明 `motion-preset`：

```ts
definePartPlugin({
  name: 'widgets',
  kinds: { 'widget-template': { required: ['layout'] } }, // 这种定义除通用字段外必须有 layout
  extensions: [
    {
      descriptor: { kind: 'widget-template', id: 'kpi-card@1', layout: 'grid' },
      value: renderKpiCard
    }
  ]
})

host.catalog.byKind('widget-template') // 按登记顺序列出可用的该种定义
host.catalog.providerOf('kpi-card@1') // 'widgets'
```

- 每个种类只有一个所有者插件；另一个插件再声明同名种类时安装失败（`KIND_CONFLICT`）。其他插件只用 `extensions` 提交这种定义。
- `extensions` 里的每个定义按种类的要求校验，再像内置定义一样登记进目录，参与冲突检测、能力清单和规则检查。`value` 是随定义保存的运行时内容。
- `byKind` 只列出可用的定义（插件被挂起时其定义不可用），耗时与结果数量成正比。

## 所有者凭证

宿主在安装每一代插件时签发一个凭证，作为 `onInstall` 的第三个参数交给插件。Feature 提供登记方法时（例如 dom 的 `events.registerSource`、编辑器的 `registerPanel`），调用方要把这个凭证作为 `owner` 传进来，登记方法用 `assertOwner(owner)` 核对：

```ts
import { assertOwner, type IPluginOwner } from '@migaia/part-host'

class PanelRegistry {
  readonly #panels = new Map<string, { readonly owner: string; readonly title: string }>()

  register(owner: IPluginOwner, id: string, title: string): () => void {
    assertOwner(owner) // 不是宿主签发的、或属于已释放的一代时抛 OWNER_INVALID
    const current = this.#panels.get(id)
    if (current !== undefined && current.owner !== owner.name) throw panelDuplicate(id) // 本包按错误码规范创建的错误
    const entry = { owner: owner.name, title }
    this.#panels.set(id, entry)
    return () => {
      if (this.#panels.get(id) === entry) this.#panels.delete(id)
    }
  }
}
```

- 凭证只有 `name` 可读；手写的 `{ name: 'x' }` 不是凭证。插件的一代被释放后，它的凭证失效。
- 同一插件的新一代登记同一个名字时，按 `owner.name` 判断为同一所有者，顶替旧的登记；不同名字的所有者登记同名项时，由登记方返回自己的重复错误码。
- 用凭证登记过运行时实现的插件被替换后，宿主重建挂载，让新实现生效。
- 对应目录描述的登记（例如事件源）还要求描述由同一插件提交；只在运行时使用的登记（例如动效引擎）只需要凭证。

## 读取已装入的蓝图

编辑器和调试工具用这三个方法读取宿主里的蓝图：

```ts
host.blueprint.list() // [{ id: 'site', version: 3 }, …]，按装入顺序
host.blueprint.document('site') // 当前的原始文档（应用过补丁），没有装入时为 undefined
host.blueprint.blueprintOf('site/outlet') // 静态地址所在蓝图的 id，例如 'site'
```

`document` 返回的是作者写的文档，不是增强后的树；站内编辑器的 JSON5 视图和远端编辑器同步都读它。

## 远端下发与开发态检查用到的宿主接口

- **装入新版本：** `host.blueprint.update(document)` 比较新旧版本，只重算配置组或子节点列表变化的地址（以及增删节点的父地址）；根节点 tag 变化时全量重算；新版本有 error 时当前版本保持不变；没有装入过的 id 等同 `load`。
- **能力清单：** `host.catalog.manifest(build)` 返回 `{ format: 1, build, definitions, renderers }`，列出当前可用的全部定义（暂停插件的不计入）与渲染器名，供客户端下发校验使用。
- **effect 信任档：** `restricted` 档 effect 的 ctx 只有 `resources.run`、`state.read/write`、`dispatch`、`part()`，`features` 与 `models` 为空；可用的命令与状态路径前缀写在定义的 `meta['part.grants']`（`{ resources: ['orders@1:create'], state: ['page.form'] }`），由安装它的插件决定，越权以 `EFFECT_FORBIDDEN` 拒绝并报告一次。`isolated` 档交给 `effect` Feature 上 `setIsolatedRunner` 登记的执行器，没有执行器时以 `EFFECT_ISOLATION_UNAVAILABLE` 拒绝。
- **诊断上下文：** `host.diagnostics.setContext({ version, snapshot })` 之后，`onError(error, info)` 的第二个参数为 `{ address?, context }`，错误对象本身不变。
- **开发态追踪：** 核心 Feature `trace` 提供 `steps`、`events`、`addresses`、`resolved`、`subscribe`。只有在 `development` 条件下（vitest、`bun build --conditions=development`、Vite 开发服务器）才记录；生产构建（`bun build --production` 或 `NODE_ENV=production`）解析到空实现，产物中没有记录代码。推导的每次计算记在 `$derive:<推导 id>` 下，`detail.args` 是求值后的参数。
- **替换定义：** `host.replace` 或 `unUse` 改变推导、增强器或 effect 后，缓存的推导结果作废、用到增强器的地址重新增强、下一次 effect 运行用新定义。

## 目录变更订阅

`host.catalog.subscribe(listener)` 在每次插件变更（`use`、`unUse`、`replace`、`configure`）结束后，按净差告诉你哪些定义新增、替换或撤下：

```ts
const stop = host.catalog.subscribe((change) => {
  for (const entry of [...change.added, ...change.replaced])
    palette.put(entry.id, host.catalog.get(entry.id))
  for (const entry of change.removed) palette.drop(entry.id)
})
```

- 一次变更最多一条事件；被回滚的变更、内容没变的换代都不发事件。两边都带 `revision`（内容哈希）时按 `revision` 判断是否替换，否则按对象身份。
- 事件在挂载已收到变更集之后、经宿主串行队列送达，`sequence` 从 1 递增；`createPartHost` 的初始安装不发事件。
- 订阅不重放历史：先读目录，再按 `id` 覆盖式应用事件。监听器抛错只报告一次 `CATALOG_LISTENER_FAILED`。监听器只记录变化，重活自己异步做，否则会推迟后面的 `load`、`patch`。
- 同一个插件一代里重复的 `id@major` 以 `DEFINITION_DUPLICATE` 拒绝。

## 卸载蓝图

`await host.blueprint.unload(id)` 按创建逆序卸下这个蓝图的全部挂载，再把它从已载入集合删除，返回 `{ blueprintId, unmounted }`。状态值保留；之后的 `patch` 以 `BLUEPRINT_UNKNOWN` 拒绝。某个渲染器清理抛错时，蓝图照样删除，`unload` 以 `BLUEPRINT_UNLOAD_FAILED`（`AggregateError`）拒绝。正在运行的订阅会被中止。

## 订阅的条件、参数与链

蓝图节点与订阅可以描述“什么时候、带什么、接着做什么”，宿主在分派时求值：

- `when`：节点条件（渲染器据此创建或卸下子树，隐藏节点的事件被丢弃）与订阅条件（为假时整条链不执行）。条件可用 `$not`、`$and`、`$or`（短路）与比较 `$eq`、`$in`。
- `args`：任意深度的值引用（`$state`、`$derive`（带自己的 `args`）、`$item`、`$event`、`$resource`、`$route`，链里另有 `$origin`、`$previous`、`$error`），`$merge` 浅合并多个对象。效果从 `event.args` 读到冻结对象，`event.detail` 不变。
- `into`：运行期间写 `{ pending: true }`，结束写 `{ pending: false, result }` 或 `error`。
- `then` 按顺序运行，每步可带 `when`、`args`；处理函数或任一步失败进入 `catch`：一步，或按顺序运行的步骤列表，每步可带 `when`、都可读 `$error`，`$previous` 是它前一步的结果；`catch` 里的步骤不能再带 `then`/`catch`。`catch` 中某步失败时以 `CHAIN_STEP_FAILED` 报告（该步错误在 `cause`），其后的步骤不运行，也不会再被捕获，原失败随后照常报告一次。没有 `catch` 处理的失败照常报告（步骤为 `CHAIN_STEP_FAILED`），`dispatch` 以该错误拒绝。
- 运行期间蓝图被卸载、订阅被 `patch` 替换、节点条件变假或宿主释放时，运行的 `event.signal` 被中止，结果被丢弃，`into.pending` 回到 `false`。

## 平台插件 `part:platform`

`createPartHost` 默认最先安装它，提供平台效果 `part.invalidate@1`（等重新读取结束才完成）、`part.set-state@1`、`part.read@1`、`part.confirm@1`、`part.dialog.resolve@1`、`part.form.submit@1`、`part.form.reset@1`，派生 `part.dialog.ready@1`（参数 `{ args: { $state: 'dialog.args' }, values: { $state: 'dialog.values' } }`）、`part.forms.dirty@1`，以及内存命名空间 `dialog`、`once`。

确认对话框不自带界面：宿主把确认片段（`confirmFragment`，默认 `confirm-dialog@1`，由 shadcn 插件提供）合成一个蓝图，挂进 dom 插件提供的普通容器。片段用 `part.dialog.resolve@1` 回传 `{ choice, values }`，取消为 `choice: null`。链里写 `when: { $eq: [{ $previous: 'choice' }, 'confirm'] }` 判断。同一时刻只开一个，其余排队；没有容器或片段时以 `DIALOG_UNAVAILABLE` 拒绝。`host.configure('part:platform', { confirmFragment })` 换片段。

## 命令物料

`defineCommandMaterials({ catalog, transport })` 把契约命令表生成插件 `part:commands`：读命令成为资源 `cmd.<名>@1`（标签是裸命令名），写命令成为效果 `cmd.<名>@1`，全部经 `transport` Feature 的 `call(name, input, signal)` 发请求。写命令自动带新的幂等键与 `expectedVersion`（参数、订阅 `version` 或表单版本；都没有时以 `COMMAND_INPUT_INVALID` 拒绝且不发请求），成功后按 `invalidates` 失效并等重新读取结束才返回，所以链的下一步读到新数据。输出里的 `x-secret` 字段不进 `into`，只写进 `once`。插件效果经 Feature `commands` 调用同一传输。以分页读命令 id 为 handler 的订阅读下一页并追加到 `data.items`。

## 表单与未保存

渲染器对带 `form` 的节点调用 `host.forms.mount(node)`：`initial` 变化时重置 `values` 与 `saved`，`submit()` 运行表单效果并写 `saved`、`issues`。`guard: true` 的表单与插件经 `host.forms.track(key, { isDirty, label, subscribe })` 登记的来源组成未保存集合，`host.forms.dirty()` 与派生 `part.forms.dirty@1` 读它。

## 内存命名空间

`memoryStateStore(namespace, source)` 是一个不持久化的内存命名空间（底层 `MemoryTree`：点路径读写、写时复制父级、写 `undefined` 删除键），插件放进 `stores` 即可用 `host.state` 读写，嵌套路径的读写一致。平台的 `dialog`、`once` 与 studio 的 `studio` 命名空间都用它。

## 节点 hook

`defineHook({ id, type, args, result?, events?, actions?, async?, deps?, react })` 定义一个节点 hook，插件体放进 `hooks`。节点写 `hooks: [{ as, use, args? }]`，渲染器按顺序调用：

- `$hook: '<as>'`（可带 `path`）读结果；渲染内读本次渲染的值，链里读最近一次提交写入结果表的值。
- `hook:<as>.<event>` 订阅 hook 发出的事件，`$event` 是事件详情。
- `part.hook.call@1 { node?, as, action, args? }` 调用 hook 的动作；参数按动作 schema 检查，不符时报 `HOOK_ARGS_INVALID`。
- 订阅写 `concurrency: 'parallel' | 'queue' | 'restart' | 'exhaust'` 决定同一事件再次触发时的处理；推导 `part.subscription.pending@1` 读某个订阅是否在运行（用于提交按钮的 `disabled`）。队列最多 100 项，满时报 `SUBSCRIPTION_QUEUE_FULL`。

宿主不调用 hook：它保存每个节点实例的结果表与动作表（`host.hooks`），由渲染器在组件内调用 `react` 并写回。React 渲染器的内置 `react.*@1` hook 见 part-plugin-react。

## 部件状态后端

节点可以声明 `state: { reducer?, initial? }`。`initial` 在实例挂载时求值一次，与属性播种同名时 `initial` 优先；`reducer` 指向 `defineReducer({ id, actions, reduce })`，`reduce` 必须是纯函数。订阅用 `part.dispatch@1 { node?, type, payload? }` 派发 action：`assign`（`{ path, value }`）是内置的路径赋值，其他类型必须在 reducer 的 `actions` 里声明，否则报 `HOOK_ARGS_INVALID`；`reduce` 抛出时报 `STATE_REDUCER_FAILED`，状态不变。`$state: 'part.<实例>.<字段>'` 读取，`part.set-state@1` 写入（转成 `assign`）。

`part` 状态由一个可替换的后端持有（`host.partState`）：

- 缺省后端用宿主自己的存储，不支持 transition：订阅的 `transition` 被忽略，链照常运行，每个宿主报告一次 `TRANSITION_UNSUPPORTED`。
- `definePartStateBackend({ create(context) })` 安装别的后端（插件名固定为 `part:state-backend`，同时装两个报 `STATE_BACKEND_CONFLICT`）。React 渲染器的 `reactPartState()` 就是这样一个后端，必须和 `reactPlugin` 一起装。
- 后端的 `dispatch(instance, action, run)` 收到写入所属的链运行（`run.signal` 是这次订阅运行的中止信号，链里每一步的 `event.signal` 都是它）；支持 transition 的后端据此只把该链自己的写入放进 transition。
- 渲染器在实例挂载、卸载时调用 `host.partState.mount`/`unmount`；studio 与 devtools 经 `host.partState.snapshot` 读快照。

## 持久状态

`defineStateStore({ namespace: 'prefs', source: 'context', persist: 'local' })` 得到一个内存命名空间，值存进 dom 插件提供的本地存储，键为 `part.state.<命名空间>.<用户 id>`（用户取 `cmd.auth.me@1` 的 `data.user.id`）。用户未知时只在内存里；读写失败报告 `STATE_PERSIST_FAILED`，继续用内存值。

## 全局错误出口与 `part:error`

宿主只有一个错误出口：每次报告带来源（`native`、`render`、`boundary`、`effect`、`resource`、`host`，由报告点给出）与节点地址，交给 `createPartHost({ onError })`。`onError(error, info)` 的第二个参数是 `{ source, address }`，只读第一个参数的旧回调照常工作；Sentry 一类上报服务接在这里。

元数据用平台事件 `part:error` 处理错误，例如显示提示：

```json
{
  "tag": "app-shell@1",
  "facets": {
    "events": {
      "part:error": {
        "handler": "toast.show@1",
        "args": { "message": { "$event": "error.message" } }
      }
    }
  }
}
```

- 只分派给已挂载的根蓝图的根节点订阅，按挂载顺序；已装入未挂载的蓝图不响应。
- `$event.error` 是摘要（`name`、`message`、`source`、`code`），不含原对象与 `stack`。
- 每宿主每秒至多分派 20 次；超出的次数在该秒结束时合并成一次 `ERROR_EVENTS_DROPPED` 报告（`detail.dropped`），`onError` 不限流。
- `part:error` 订阅自己的效果失败只报告给 `onError`，不再分派，避免递归。
- 浏览器原生错误要由 dom 插件的 `captureNativeErrors` 打开；其余全局监听写成 `type: 'events'` 的 hook。

## 资源条目的直接写入

`host.resources.setData(id, params, data)` 经当前资源引擎替换一个已缓存条目的数据，读取方立即看到新值，不触发重读；还没被读过的条目不动（第一次读取会加载当前值）。插件用它把自己的状态推给读取方，例如路由插件的 `router.navigation@1`。id 不在目录中时以 `RESOURCE_UNKNOWN` 拒绝。

## 错误码

source 为 `part.host`：`ERROR_EVENTS_DROPPED`（见上节）、`BOUNDARY_RENDERER_UNSUPPORTED`（渲染器不支持节点的 `boundary` 层，该层被忽略；每宿主报告一次）、`ROUTER_ENGINE_CONFLICT`（装了两个路由引擎插件）、`CATALOG_CONFLICT`、`ENHANCER_CYCLE`、`ENHANCER_MUTATED_INPUT`、`DERIVE_ASYNC_UNDECLARED`、`DERIVE_ARGS_INVALID`、`EFFECT_FAILED`、`RENDERER_MISSING`、`RENDERER_DUPLICATE`、`HOST_DISPOSED`、`BLUEPRINT_UNKNOWN`、`MODIFIER_PLACEMENT_MISMATCH`、`RESOURCE_UNKNOWN`、`RESOURCE_COMMAND_UNKNOWN`、`MODEL_UNKNOWN`、`ARGS_INVALID`、`EFFECT_FORBIDDEN`、`EFFECT_ISOLATION_UNAVAILABLE`，以及 store 相关的 `STATE_*` 码（见 [接入自己的 store](#接入自己的-store)）。hook 与部件状态的码：`HOOK_*`、`SUBSCRIPTION_QUEUE_FULL`（见 [节点 hook](#节点-hook)），`STATE_BACKEND_CONFLICT`、`STATE_REDUCER_FAILED`、`TRANSITION_UNSUPPORTED`（见 [部件状态后端](#部件状态后端)），`HANDLE_UNKNOWN`（渲染器的句柄表里没有这个句柄名，通常是 hook 已卸载）。切片更新与调度的码：`STATE_PATCH_INVALID`、`STATE_PATCH_TARGET_MISSING`、`STATE_PATCH_FAILED`、`STATE_STORE_ACTION_INVALID`、`STATE_STORE_ACTION_FAILED`、`SCHEDULER_CONFLICT`、`SCHEDULE_FALLBACK`（见 [切片更新](#切片更新statepatch1) 与 [效果调度](#效果调度步骤的-schedule)）。装配相关的码：

- `PLUGIN_OPTIONS_INVALID`：合并后的选项没有通过工厂的 `schema`，或者给静态插件传了选项（宿主级 `config`、组参数或 `configure`）。什么也不安装或改变，问题在 `cause`。
- `PLUGIN_GROUP_CONFLICT`：插件组与已安装的插件或组同名；一个成员也不装。
- `PROJECT_PARAMS_UNKNOWN`：`project.plugin(params)` 的键不是某个工厂成员的名字；调用时立即抛出。
- `HOST_NOT_READY`：`host.ready()` 失败，至少一个插件的 `ready` 失败；`AggregateError`，`errors` 按安装顺序放着原始失败。
- `HOST_READY_TIMEOUT`：`host.ready({ timeoutMs })` 超时，消息列出未就绪的插件；就绪在后台继续。
- `PLUGIN_READY_FAILED`：某一代插件的 `ready` 失败；经 `onError` 报告一次，原错误在 `cause`。
- `KIND_CONFLICT`：另一个插件已经是这个扩展种类的所有者。
- `OWNER_INVALID`：登记方法收到的 `owner` 不是宿主签发的，或属于已释放的一代。

插件安装期间的错误由 plugin-host 包装为 `PLUGIN_INSTALL_FAILED`，原错误在 `cause`。

## 构建与验证

```bash
pnpm --filter @migaia/part-host run fmt
pnpm --filter @migaia/part-host run lint
pnpm --filter @migaia/part-host run typecheck
pnpm --filter @migaia/part-host run test
```

## 使用国际化（`defineMessages` / `defineLocales` / `part.locale.set@1` / `part.i18n.error@1`）

在插件中通过 `defineMessages` 贡献消息目录，在应用插件中通过 `defineLocales` 配置语言与持久化；蓝图中使用 `{ $t: 'ns:key' }` 读取译文、使用 `part.locale.set@1` 切换语言、使用 `part.i18n.error@1` 将服务端错误映射为用户提示。
