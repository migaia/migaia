# `@migaia/part-plugin-query-ahooks` 使用手册

## 请求层

part 宿主把资源的读取交给“资源引擎”。本包提供的引擎用 ahooks 3.11.0 的 `useRequest` 执行每一次读取。宿主负责资源定义、参数求值、绑定与平台效果；引擎负责缓存、读取状态与写操作记录。

### 安装

```ts
import { ahooksRequest } from '@migaia/part-plugin-query-ahooks'

const host = await createPartHost({
  plugins: [
    ahooksRequest({
      defaults: { staleTime: 30_000, ahooks: { focusTimespan: 10_000 } },
      plugins: [auditPlugin],
      providers: [TenantProvider],
      cacheStorage: sessionCache
    }),
    ...appPlugins
  ]
})
```

- `ahooksRequest(options)` 是引擎插件，占用引擎槽 `part:resource-engine`；运行中换引擎用 `host.replace(RESOURCE_ENGINE_PLUGIN, ahooksRequest())`。换引擎时缓存不迁移，新引擎重新读取。
- 引擎插件同时登记 `query.ahooks@1` 命名空间的 JSON Schema，契约规则 `query.engine-field` 用它检查元数据里的 `ahooks` 块。
- `defaults`：每个资源选项下面的缺省值（核心字段与 `ahooks` 块，`ahooks` 块按字段合并）。
- `plugins`：`useRequest` 的第三个参数，原样传给每一次读取。插件的 `onInit`、`onBefore`、`onRequest`、`onSuccess`、`onError`、`onFinally`、`onCancel`、`onMutate` 全部照常调用。
- `providers`：包在引擎内部 React 树外层的组件（第一个在最外），插件里读到的 context 就来自它们。它们只包引擎自己那棵不挂到页面上的树，不是渲染器的根提供者：本引擎不提交 `reactProviders`，页面上的部件需要同一个 context 时，另写进 part-plugin-react 的 `providers` 选项。
- `cacheStorage`：`{ get(key), set(key, value), delete(key) }`，代替内存缓存，对应 `useRequest` 的 `setCache`/`getCache`。值的形状是 `{ data, params, time }`。用它时缓存键不加引擎前缀，几个宿主可以共用同一份缓存；过期由存储自己决定。

### 它怎样运行

`useRequest` 只有钩子形式。引擎在一个不挂到页面上的 React 根里，为每个正在被观察或正在读取的条目挂一个不渲染任何东西的组件，组件里调用真正的 `useRequest`。读取的所有规则都由 ahooks 自己执行；引擎在每次提交后读取 ahooks 的实时状态，发布为资源快照。条目不再被观察时组件卸载，ahooks 取消进行中的读取，引擎中止它的 `signal`。

因此引擎只能在有页面 `document` 的环境里创建；没有时创建失败，码 `RESOURCE_ENGINE_UNAVAILABLE`（错误域 `part.query.ahooks`）。

### 选项怎样对应

核心字段（与引擎无关，写在资源的 `query` 块里）：

| 核心字段 | `useRequest` 选项 |
|---|---|
| `manual` | `manual` |
| `enabled` | `ready` |
| `staleTime` | `staleTime` |
| `gcTime` | `cacheTime` |
| `retry`（次数；`true` 为不限） | `retryCount`（`-1`） |
| `retryDelay`（毫秒） | `retryInterval`；不写时用 ahooks 的指数退避 |
| `pollInterval` | `pollingInterval` |
| `pollInBackground` | `pollingWhenHidden` |
| `refetchOnFocus` | `refreshOnWindowFocus`（宿主没有 `part.environment` 服务时不生效，与内置引擎相同） |
| `debounce` / `throttle`（毫秒） | `debounceWait` / `throttleWait` |
| `loadingDelay` | `loadingDelay` |

由引擎自己实现的核心字段：`keepPrevious`（新参数先显示同一资源上一次的数据，快照 `placeholder: true`）、`placeholder`、`initial`（预先写入缓存，写入时间为当时，在 `staleTime` 内不读取）、`select`（宿主求值后的函数，发布快照前调用）、`refetchOnMount: false`（有缓存时新观察不读取）、`refetchOnReconnect`（读宿主服务 `part.environment`，从离线回到在线时刷新）。`mode: 'suspense'` 由渲染器处理，引擎发布的快照不变。

`query.ahooks` 命名空间里的字段：`pollingErrorRetryCount`、`refreshDeps`（宿主求值后的值列表，任一变化即刷新）、`focusTimespan`、`debounceLeading`、`debounceTrailing`、`debounceMaxWait`、`throttleLeading`、`throttleTrailing`、`cacheKey`（代替条目键；同一个键的条目共用缓存数据）。块里出现 schema 之外的字段时，引擎报告 `ENGINE_OPTION_INVALID` 并忽略整个块。

`retry` 或 `retryDelay` 是宿主求值后的函数时，ahooks 没有对应的回调：引擎关掉 ahooks 自己的重试，用一个内部插件按同样的规则重试（失败后按 `retryDelay(失败次数, 错误)` 等待，再 `refresh`），是否继续由 `retry(失败次数, 错误)` 决定。写操作用同一套规则。

### 结果怎样对应

| `useRequest` 返回 | 资源快照或引擎操作 |
|---|---|
| `data` / `error` / `loading` | 快照 `data`、`error`（`{ code?, message }`，原始错误经 `errorOf` 取得）、`status`；`fetching` 统计进行中的读取，`loadingDelay` 期间也为真 |
| `params` | 快照 `engine.params` |
| `run` / `runAsync` | `fetch(entry)`（手动条目也执行），结果即 `runAsync` 的结果 |
| `refresh` / `refreshAsync` | `refetch(filter)`，等读取结束 |
| `mutate` | `setData(entry, data)`，返回旧值 |
| `cancel` | `cancel(filter)`：ahooks 丢弃结果，读取的 `signal` 中止 |
| `clearCache` | `remove(filter)` 删除匹配条目的缓存，`clear()` 删除本引擎的全部缓存 |
| `CancelledError` / `isCancelledError` | 被取消或被新读取取代的读取不算失败，不发 `query:error`；直接等待它的 `fetch` 以 `CancelledError` 拒绝 |

生命周期回调变成宿主事件：`onBefore` → `request:before`，`onSuccess` → `query:success`，`onError` → `query:error`，`onFinally` → `request:finally` 与 `query:settled`。

### 写操作

ahooks 没有写操作缓存，引擎自己记录：`mutate(key, run, options, variables)` 立即计入 `mutating`，同一 `scope` 的写操作依次执行，失败按 `retry` / `retryDelay` 重试（规则同 ahooks），发出 `mutation:mutate`、`mutation:success`、`mutation:error`、`mutation:settled`。`mutationState` 按提交顺序列出记录，结束五分钟后移除；`resetMutations(filter)` 删除已结束的匹配记录，进行中的写保留（与内置引擎、TanStack 引擎相同）。离线时写操作不暂停，`resumePaused` 立即完成。`variables` 记在写记录与 `mutation:*` 事件上。

### 其他引擎操作

- `observeAll(entries, listener)`：ahooks 没有 `useQueries`，引擎为每个条目各观察一次，任一条目变化后把全部快照按条目顺序交给 `listener`。
- `ensure(entry)` 有缓存就返回（不管是否过期），否则读一次；`prefetch(entry)` 数据新鲜时不读，失败只留在快照上，不拒绝。
- `invalidate(filter, { refetchType, cancelRefetch })`：先把匹配条目标为过期，再按 `refetchType` 重读（缺省 `active` 只重读有观察者的，`inactive`、`all`、`none` 同 TanStack）；`cancelRefetch: false` 时正在读取的条目沿用当前读取。
- `dataOf(filter)` 列出有数据的匹配条目；`setDataOf(filter, updater)` 逐条改写并返回旧值，供回滚。
- `dehydrate(filter)` 输出有数据的匹配条目（含写入时间）的 JSON；`hydrate(entries)` 把它们写进本引擎缓存，`staleTime` 决定下次观察是否重读。ahooks 没有持久化，`restoring()` 总为 `false`。

### 分页读取

资源带分页时，引擎按 ahooks 两个分页钩子的规则读取（这两个钩子不接受 `useRequest` 插件，所以引擎在条目自己的 `useRequest` 上照它们的规则实现）：

- 页码分页（资源有 `size`，没有游标函数）照 `usePagination`：运行参数为 `[params, current]`，读取第 `current - 1` 页；`fetchPage(entry, 'next' | 'previous')` 把 `current` 加减一，并像 `onChange` 一样限制在 `1` 到 `totalPage` 之间；`total` 取结果的 `total` 字段。快照带 `page`、`hasNext`/`hasPrevious` 与 `engine.pagination`（`current`、`pageSize`、`total`、`totalPage`）。`refreshDeps` 变化时回到第 1 页。
- 游标分页（`http-api` 的 `paging`）照 `useInfiniteScroll`：数据是 `{ pages, pageParams }`；`fetchPage` 在末尾追加（`next`）或在开头插入（`previous`）一页，超过 `maxPages` 时去掉另一端；没有下一页时什么都不读。快照带 `hasNext`/`hasPrevious`、`fetchingNext`/`fetchingPrevious` 与 `engine.noMore`、`engine.loadingMore`。挂载、`refetch`、轮询、焦点刷新都从第一页重新读取，与 `reload` 相同。
- 没有分页的条目调用 `fetchPage` 不做任何事。

### `refreshDepsAction`

`ahooks.refreshDepsAction: true` 时，`ahooks.refreshDeps` 变化不再刷新条目，而是发出事件 `request:deps-change`（载荷含 `key`、`params`、`deps`），由订阅它的效果链决定做什么。

## 构建与验证

```bash
pnpm --filter @migaia/part-plugin-query-ahooks run fmt
pnpm --filter @migaia/part-plugin-query-ahooks run lint
pnpm --filter @migaia/part-plugin-query-ahooks run typecheck
pnpm --filter @migaia/part-plugin-query-ahooks run typecheck:test
pnpm --filter @migaia/part-plugin-query-ahooks run test
```

用例在 Chromium 中运行真实的 ahooks（`*.test.tsx`），无页面的用例在 Node 中运行（`*.test.ts`）。
