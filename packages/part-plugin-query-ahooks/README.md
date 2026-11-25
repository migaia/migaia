# @migaia/part-plugin-query-ahooks

part 宿主的资源引擎：页面元数据里的每个资源读取都交给 ahooks 3.x 的 `useRequest` 执行。防抖、节流、轮询、聚焦刷新、缓存与新鲜期、重试、延迟显示加载、自定义插件，行为与直接在组件里写 `useRequest` 完全一样；页面元数据不用为换引擎改一个字。

## 为什么选它

团队已经在用 ahooks，希望元数据资源与手写组件遵循同一套请求规则（同样的防抖、轮询、缓存键与插件），又不想在页面里写钩子代码时，用这个引擎。它跑的是真正的 `useRequest`，不是仿写，所以 ahooks 的边界行为（例如 `staleTime` 依赖缓存键、取消不算失败）原样保留。

## 从这里开始

```ts
import { ahooksRequest } from '@migaia/part-plugin-query-ahooks'

const host = await createPartHost({
  plugins: [ahooksRequest({ defaults: { staleTime: 30_000 } }), ...appPlugins]
})
```

资源的 `query` 块写与引擎无关的核心字段（`debounce`、`pollInterval`、`retry` 等），ahooks 独有的选项写在 `query.ahooks` 里（例如 `{ "ahooks": { "pollingErrorRetryCount": 3 } }`）。运行中换引擎用 `host.replace(RESOURCE_ENGINE_PLUGIN, ahooksRequest())`。

引擎需要页面 `document`：它在一个不挂到页面上的 React 根里运行 `useRequest`。没有页面的宿主上创建引擎会失败，码 `RESOURCE_ENGINE_UNAVAILABLE`。分页读取按 `usePagination`（页码分页）与 `useInfiniteScroll`（游标分页）的规则执行，见 [USEGUIDE.md](USEGUIDE.md)。
