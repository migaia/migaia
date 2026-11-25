# @migaia/part-plugin-query-tanstack

[English](./README.en.md) · [使用手册](./USEGUIDE.md)

part 宿主的资源引擎，底层是 TanStack Query v5（`@tanstack/query-core` 与 `@tanstack/react-query`，锁定 5.108.2）。蓝图里的资源绑定、写效果和平台查询效果都跑在同一个 `QueryClient` 上；手写的 React 部件直接调用 `useQuery`、`useMutation` 时用的也是这个客户端，同一个查询键共享缓存。

页面元数据不用为它改写：核心选项（`staleTime`、`retry`、`pollInterval`、`keepPrevious` 等）在内置引擎和本引擎上含义相同。TanStack 独有的选项写在查询块的 `tanstack` 命名空间里，例如 `networkMode`、`notifyOnChangeProps`、`structuralSharing`、无限查询的 `getNextPageParam`。

## 请求层

### 从这里开始

```ts
import { createPartHost } from '@migaia/part-host'
import { QueryClient } from '@tanstack/react-query'
import { tanstackQuery } from '@migaia/part-plugin-query-tanstack'

/** 应用自己的客户端：手写部件和元数据资源共用它。 */
const client = new QueryClient()

const host = await createPartHost({
  plugins: [
    tanstackQuery({ client, defaultOptions: { queries: { staleTime: 30_000 } }, devtools: true })
  ]
})
```

`tanstackQuery` 占用资源引擎插件位 `part:resource-engine`，所以装上它就替换了内置引擎；运行中换回别的引擎用 `host.replace(RESOURCE_ENGINE_PLUGIN, other)`。插件同时登记 `tanstack` 命名空间的 JSON Schema，契约规则 `query.engine-field` 和编辑器据此检查字段名和取值。

### 资源绑定写 TanStack 选项

```json
{
  "$resource": "orders.list@1",
  "params": { "status": "open" },
  "query": {
    "staleTime": 30000,
    "keepPrevious": true,
    "tanstack": { "networkMode": "offlineFirst", "notifyOnChangeProps": ["data", "error"] }
  }
}
```

回调写成推导引用，宿主在交给引擎前已经把它们变成函数：`{ "select": { "$derive": "orders.only-open@1", "args": { "list": { "$value": "" } } } }`（`$value` 是库传给回调的第一个参数）。

### 与手写部件共用客户端

引擎插件经插件体 `reactProviders` 提交一个 `client` 层的根提供者。装了 `@migaia/part-plugin-react` 时，渲染器自动把它包在每个挂载的根上，不需要手动包裹；手写部件里的 `useQuery`、`useQueryClient` 因此拿到的就是引擎的客户端。提供者里挂 `QueryClientProvider`、持久化恢复状态（`useIsRestoring`），`devtools: true` 时再挂 `ReactQueryDevtools`。

只有在 part 挂载之外另开 React 根、又要用同一个客户端时，才需要自己取这份定义：

```tsx
import { tanstackProvider } from '@migaia/part-plugin-query-tanstack'

/** 与引擎插件提交的是同一份根提供者定义（`client` 层）。 */
const provider = tanstackProvider(enginePlugin)
```

## 进一步

- [使用手册](./USEGUIDE.md)：全部选项、引擎附加操作、生命周期事件、持久化与水合、错误码。
