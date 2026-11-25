# @migaia/part-plugin-query-ahooks

A resource engine for part hosts that runs every resource read of the page metadata through ahooks 3.x `useRequest`. Debounce, throttle, polling, refresh on focus, cache and stale time, retries, loading delay and custom plugins behave exactly as when a component calls `useRequest` itself; the page metadata does not change when you switch engines.

## Why choose it

Use it when the team already uses ahooks and wants metadata resources and hand-written components to follow the same request rules (the same debounce, polling, cache keys and plugins) without writing hook code in pages. It runs the real `useRequest`, not a copy, so ahooks' edge behaviour (for example, `staleTime` depends on a cache key, and a cancellation is not a failure) stays as it is.

## Start here

```ts
import { ahooksRequest } from '@migaia/part-plugin-query-ahooks'

const host = await createPartHost({
  plugins: [ahooksRequest({ defaults: { staleTime: 30_000 } }), ...appPlugins]
})
```

A resource's `query` block holds the engine-independent core fields (`debounce`, `pollInterval`, `retry` and the rest); options only ahooks has go in `query.ahooks` (for example `{ "ahooks": { "pollingErrorRetryCount": 3 } }`). To switch engines on a running host, call `host.replace(RESOURCE_ENGINE_PLUGIN, ahooksRequest())`.

The engine needs a page `document`: it runs `useRequest` in a React root that is not attached to the page. Creating the engine on a host without a page fails with `RESOURCE_ENGINE_UNAVAILABLE`. Paged reads follow the rules of `usePagination` (page-index paging) and `useInfiniteScroll` (cursor paging); see [USEGUIDE.en.md](USEGUIDE.en.md).
