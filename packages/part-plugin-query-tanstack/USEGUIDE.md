# @migaia/part-plugin-query-tanstack 使用手册

[English](./USEGUIDE.en.md) · [README](./README.md)

## 请求层

part 宿主把资源的读取、缓存和写入交给“资源引擎”。本包是基于 TanStack Query v5 的引擎：宿主照常解析资源绑定、参数和平台效果，读写的状态机、缓存、重试和串行由 TanStack 的 `QueryClient` 负责。

### 装配选项

`tanstackQuery(options)` 返回引擎插件。选项都是装配期代码，回调直接写函数：

| 选项 | 作用 |
|---|---|
| `client` | 应用自带的 `QueryClient`。给了它，手写部件和元数据资源共用同一个缓存；引擎释放时不清空它。不给时插件自己建一个，引擎释放后清空 |
| `defaultOptions` | `{ queries, mutations }`，写成查询块（核心字段加 `tanstack` 命名空间），写进 `setDefaultOptions` |
| `queryDefaults` | `[{ resource, options }]`，按资源 id 写进 `setQueryDefaults([resource])` |
| `mutationDefaults` | `[{ mutation, options }]`，按写操作 id 写进 `setMutationDefaults([mutation])` |
| `persist` | `{ persister, maxAge?, buster?, dehydrateOptions?, hydrateOptions? }`，交给 `persistQueryClient`。恢复期间 `restoring()` 为真，提供者里的 `useIsRestoring()` 也为真 |
| `hydrate` | 脱水状态，第一个引擎创建时水合进缓存 |
| `devtools` | 为真时提供者挂 `ReactQueryDevtools`（按需加载，任何环境都显示） |

运行中要改缺省选项，直接调用自己那个 `client` 的 `setDefaultOptions`、`setQueryDefaults`。

### 核心选项怎样映射

| 核心字段 | TanStack |
|---|---|
| `staleTime`、`gcTime`、`retry`、`retryDelay`、`select` | 同名选项 |
| `enabled` | `enabled` |
| `manual` | `enabled: false`；读取只经 `fetch`（平台效果 `request.run@1`） |
| `pollInterval`、`pollInBackground` | `refetchInterval`、`refetchIntervalInBackground` |
| `refetchOnMount`、`refetchOnFocus`、`refetchOnReconnect` | `refetchOnMount`、`refetchOnWindowFocus`、`refetchOnReconnect` |
| `placeholder`、`initial` | `placeholderData`、`initialData`（值或函数） |
| `keepPrevious` | `placeholderData: keepPreviousData`：观察者重新读取时先显示它自己上次的数据，快照 `placeholder: true`；不同绑定之间不共享 |
| `mode: 'suspense'` | `suspense: true`（React 渲染器在 `loading` 时挂起到 `suspense@1` 边界；`QueryErrorResetBoundary` 对应边界的 `resetOnRetry`，见 part-plugin-react 使用手册） |
| `debounce` | 条目被观察满这么多毫秒后才开始第一次读取，期间释放则不读 |
| `throttle` | 同一资源的读取每个窗口最多开始一次，其余顺延 |
| `loadingDelay` | 这段时间内 `loading` 发布为 `idle` |

同一个库选项同时出现在核心字段和命名空间里时，命名空间的值生效。

### `tanstack` 命名空间

字段名就是 TanStack 的选项名：`networkMode`、`retryOnMount`、`queryKeyHashFn`、`staleTime`（可写 `'static'`）、`refetchInterval`（可写函数）、`refetchOnMount`/`refetchOnWindowFocus`/`refetchOnReconnect`（可写 `'always'`）、`notifyOnChangeProps`、`structuralSharing`、`throwOnError`、`meta`、`initialDataUpdatedAt`、`subscribed`、`suspense`、`persister`、无限查询的 `initialPageParam`、`getNextPageParam`、`getPreviousPageParam`、`maxPages`，写操作的 `mutationKey`、`scope`。另有引擎自己读的 `queryKey`（追加到查询键后面）、`infinite`、`combine`。

完整 schema 是导出的 `TANSTACK_NAMESPACE_SCHEMA`。编辑期由契约规则 `query.engine-field` 检查；运行期引擎再检查一次，不合法的字段报告一次 `ENGINE_OPTION_INVALID` 并忽略，读写照常进行。

### 查询键、标签与过滤器

条目的查询键是 `[资源 id, 参数, ...tanstack.queryKey]`，手写的 `useQuery({ queryKey: ['orders.list@1', {}] })` 与元数据资源命中同一个缓存条目。查询的 `meta.tags` 是资源的标签；`invalidate({ tags })` 等过滤操作按资源、条目键、标签与宿主谓词组成一个 `predicate`，`type`、`stale`、`fetchStatus` 用 TanStack 自己的过滤字段，每次只遍历缓存一遍。

### 引擎附加操作

除宿主的引擎接口外，引擎还提供 TanStack 专有的操作（类型 `ITanstackEngine`）：

| 操作 | TanStack |
|---|---|
| `fetch(entry, signal?)` | `query` / `infiniteQuery`（`fetchQuery` 已被库标为弃用）；调用方的中止以中止原因拒绝，不影响共享的读取 |
| `prefetch(entry)` | 读取并吞掉失败（`prefetchQuery`） |
| `ensure(entry, { revalidateIfStale })` | 有缓存就返回，否则读一次（`ensureQueryData`） |
| `invalidate(filter, { refetchType, cancelRefetch })` | `invalidateQueries` |
| `refetch`、`cancel`、`reset`、`remove` | `refetchQueries`、`cancelQueries`、`resetQueries`、`removeQueries` |
| `setData`、`getData`、`getState` | `setQueryData`（返回旧值，供回滚）、`getQueryData`、`getQueryState` |
| `dataOf(filter)`、`setDataOf(filter, update)` | `getQueriesData`、`setQueriesData` |
| `fetchPage(entry, 'next' \| 'previous')` | `fetchNextPage`、`fetchPreviousPage` |
| `observeAll(entries, listener, combine?)` | `QueriesObserver`（`useQueries` 与 `combine`） |
| `fetching`、`mutating`、`mutationState` | `isFetching`、`isMutating`、`useMutationState` |
| `resetMutations(filter)` | 从变更缓存里删掉匹配的、已结束的写入 |
| `resumePaused()`、`clear()` | `resumePausedMutations`、`clear` |
| `dehydrate()`、`hydrate(state)` | `dehydrate`、`hydrate`（与 `HydrationBoundary` 同效） |
| `restoring()`、`onRestoring(listener)` | 持久化恢复状态 |

无限查询的页参数作为条目 `load` 的第二个参数传入。

### React 根提供者

引擎插件经 `reactProviders` 提交 `client` 层的提供者，part-plugin-react 把它包在每个挂载的根上，位置在应用选项 `providers` 外面，所以应用 Provider 也能用 `useQueryClient`。装上或换掉本插件会让每个挂载整棵重新挂载（组件状态不保留），应在启动时装好。`tanstackProvider(plugin)` 返回同一份定义，供 part 挂载之外的 React 根使用。

### 生命周期事件

事件取自 TanStack 的查询缓存与变更缓存，所以手写钩子在同一个客户端上的读写也会发出：读取开始 `request:before`，成功 `query:success`，失败 `query:error`，之后 `query:settled`、`request:finally`；写入 `mutation:mutate`，然后 `mutation:success` 或 `mutation:error`，再 `mutation:settled`。目标是查询键或变更键的第一段。被取消的读取不发事件。

### 环境信号

宿主有 `part.environment` 服务时，引擎把它接到 TanStack 的 `focusManager`（聚焦且可见）与 `onlineManager`。这两个管理器是进程级的：最后一个带环境的引擎驱动它们。没有该服务时引擎给两个管理器装不监听任何事件的事件源，与内置引擎一样，聚焦与重连重读不起作用。

### 释放

`dispose()` 释放所有观察、停止事件与环境转发、中止进行中的写入。最后一个引擎释放时停止持久化；插件自建的客户端随之取消读取并清空，应用自带的客户端保留缓存。

### 错误码

| 域 | 码 | 场景 |
|---|---|---|
| `part.query.tanstack` | `ENGINE_OPTION_INVALID` | 命名空间字段不在 schema 里或取值不符；报告一次，字段被忽略 |
| `part.query.tanstack` | `PLUGIN_UNKNOWN` | `queryClientOf`、`tanstackProvider` 收到的插件不是 `tanstackQuery` 创建的（`TypeError`） |

库与传输的错误原样留在快照 `error` 对应的 `errorOf` 上；中止不加码。
