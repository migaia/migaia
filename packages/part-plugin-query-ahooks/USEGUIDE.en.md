# `@migaia/part-plugin-query-ahooks` guide

## Request layer

A part host hands resource reads to a "resource engine". The engine in this package runs every read through ahooks 3.11.0 `useRequest`. The host owns resource definitions, parameter evaluation, bindings and platform effects; the engine owns the cache, the read state and the write records.

### Install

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

- `ahooksRequest(options)` is the engine plugin; it takes the engine slot `part:resource-engine`. To switch engines on a running host, call `host.replace(RESOURCE_ENGINE_PLUGIN, ahooksRequest())`. The cache does not move to the new engine; it reads again.
- The engine plugin also registers the JSON Schema of the `query.ahooks@1` namespace. The contract rule `query.engine-field` uses it to check `ahooks` blocks in metadata.
- `defaults`: defaults under every resource's options (core fields and an `ahooks` block; the `ahooks` block merges field by field).
- `plugins`: the third argument of `useRequest`, handed unchanged to every read. Plugin hooks `onInit`, `onBefore`, `onRequest`, `onSuccess`, `onError`, `onFinally`, `onCancel` and `onMutate` all run as usual.
- `providers`: components wrapped around the engine's internal React tree (the first is outermost). Contexts that plugins read come from them. They wrap only the engine's own tree, which is never attached to the page; they are not renderer root providers. This engine contributes no `reactProviders`, so when page parts need the same context, also list it in part-plugin-react's `providers` option.
- `cacheStorage`: `{ get(key), set(key, value), delete(key) }`, replacing the in-memory cache; it is what `useRequest`'s `setCache` / `getCache` use. Values have the shape `{ data, params, time }`. With it, cache keys carry no engine prefix, so several hosts can share one cache; the storage decides expiry.

### How it runs

`useRequest` exists only as a hook. The engine keeps a React root that is not attached to the page. For each entry that is observed or being read, it mounts a component that renders nothing and calls the real `useRequest`. ahooks applies every read rule itself; after each commit the engine reads ahooks' live state and publishes it as a resource snapshot. When an entry is no longer observed, the component unmounts, ahooks cancels the running read, and the engine aborts its `signal`.

So the engine can be created only where a page `document` exists. Without one, creation fails with `RESOURCE_ENGINE_UNAVAILABLE` (error domain `part.query.ahooks`).

### Options

Core fields (engine-independent, written in a resource's `query` block):

| Core field | `useRequest` option |
|---|---|
| `manual` | `manual` |
| `enabled` | `ready` |
| `staleTime` | `staleTime` |
| `gcTime` | `cacheTime` |
| `retry` (a count; `true` means no limit) | `retryCount` (`-1`) |
| `retryDelay` (ms) | `retryInterval`; without it, ahooks' exponential backoff |
| `pollInterval` | `pollingInterval` |
| `pollInBackground` | `pollingWhenHidden` |
| `refetchOnFocus` | `refreshOnWindowFocus` (off when the host has no `part.environment` service, as in the built-in engine) |
| `debounce` / `throttle` (ms) | `debounceWait` / `throttleWait` |
| `loadingDelay` | `loadingDelay` |

Core fields the engine implements itself: `keepPrevious` (a new parameter set first shows the resource's previous data, with `placeholder: true` on the snapshot), `placeholder`, `initial` (written into the cache in advance, timed at that moment, so no read happens within `staleTime`), `select` (a host-evaluated function, called before a snapshot is published), `refetchOnMount: false` (a new observation does not read when cached data exists) and `refetchOnReconnect` (reads the host service `part.environment` and refreshes when the page goes from offline to online). `mode: 'suspense'` is handled by the renderer; the engine publishes the same snapshots.

Fields of the `query.ahooks` namespace: `pollingErrorRetryCount`, `refreshDeps` (host-evaluated values; any change refreshes), `focusTimespan`, `debounceLeading`, `debounceTrailing`, `debounceMaxWait`, `throttleLeading`, `throttleTrailing` and `cacheKey` (replaces the entry key; entries with the same key share cached data). When a block has a field outside the schema, the engine reports `ENGINE_OPTION_INVALID` and ignores the whole block.

When `retry` or `retryDelay` is a host-evaluated function, ahooks has no matching callback: the engine turns ahooks' own retry off and retries through an internal plugin with the same rule (after a failure it waits `retryDelay(failures, error)`, then calls `refresh`), and `retry(failures, error)` decides whether to go on. Writes use the same rule.

### Results

| `useRequest` result | Snapshot field or engine operation |
|---|---|
| `data` / `error` / `loading` | Snapshot `data`, `error` (`{ code?, message }`; the original error through `errorOf`) and `status`; `fetching` counts running reads, also during `loadingDelay` |
| `params` | Snapshot `engine.params` |
| `run` / `runAsync` | `fetch(entry)` (also runs manual entries); its result is `runAsync`'s result |
| `refresh` / `refreshAsync` | `refetch(filter)`, which waits for the reads |
| `mutate` | `setData(entry, data)`, which returns the previous data |
| `cancel` | `cancel(filter)`: ahooks drops the result and the read's `signal` aborts |
| `clearCache` | `remove(filter)` drops the matches' cache, `clear()` drops all of this engine's cache |
| `CancelledError` / `isCancelledError` | A read that was cancelled or replaced by a newer one is not a failure and emits no `query:error`; a `fetch` waiting for it rejects with `CancelledError` |

Lifecycle callbacks become host events: `onBefore` → `request:before`, `onSuccess` → `query:success`, `onError` → `query:error`, `onFinally` → `request:finally` and `query:settled`.

### Writes

ahooks has no write cache, so the engine keeps the records: `mutate(key, run, options, variables)` counts in `mutating` at once, writes of one `scope` run one after another, failures retry by `retry` / `retryDelay` (the ahooks rule), and the events `mutation:mutate`, `mutation:success`, `mutation:error` and `mutation:settled` are emitted. `mutationState` lists records in submission order and drops them five minutes after they end; `resetMutations(filter)` drops ended matches and keeps writes still running (the same as the built-in and TanStack engines). Writes do not pause while offline, so `resumePaused` completes at once. `variables` are recorded on the write's record and its `mutation:*` events.

### Other engine operations

- `observeAll(entries, listener)`: ahooks has no `useQueries`, so the engine observes each entry once and, after any of them changes, hands every snapshot to `listener` in entry order.
- `ensure(entry)` returns cached data whether stale or not, else reads once. `prefetch(entry)` does not read fresh data, and a failure stays on the snapshot instead of rejecting.
- `invalidate(filter, { refetchType, cancelRefetch })` marks the matches stale, then re-reads by `refetchType` (the default `active` re-reads observed entries; `inactive`, `all` and `none` as in TanStack). With `cancelRefetch: false` an entry already reading keeps that read.
- `dataOf(filter)` lists the matches that hold data. `setDataOf(filter, updater)` rewrites them one by one and returns their previous data for rollback.
- `dehydrate(filter)` returns JSON of the matches that hold data, with the time each was written. `hydrate(entries)` writes them into this engine's cache, and `staleTime` decides whether the next observation reads again. ahooks has no persistence, so `restoring()` is always `false`.

### Paged reads

For a paged resource the engine follows the rules of ahooks' two paged hooks. Those hooks take no `useRequest` plugins, so the engine applies their rules on the entry's own `useRequest`:

- Page-index paging (the resource has `size` and no cursor functions) follows `usePagination`. The run params are `[params, current]` and a read loads page `current - 1`. `fetchPage(entry, 'next' | 'previous')` moves `current` by one and keeps it between `1` and `totalPage`, as `onChange` does. `total` comes from the result's `total` field. The snapshot carries `page`, `hasNext`/`hasPrevious` and `engine.pagination` (`current`, `pageSize`, `total`, `totalPage`). A `refreshDeps` change goes back to page 1.
- Cursor paging (`http-api` `paging`) follows `useInfiniteScroll`. The data is `{ pages, pageParams }`. `fetchPage` appends a page (`next`) or prepends one (`previous`) and drops pages at the other end beyond `maxPages`; when there is no such page it reads nothing. The snapshot carries `hasNext`/`hasPrevious`, `fetchingNext`/`fetchingPrevious`, `engine.noMore` and `engine.loadingMore`. Mount, `refetch`, polling and focus refresh read again from the first page, as `reload` does.
- `fetchPage` on an unpaged entry does nothing.

### `refreshDepsAction`

With `ahooks.refreshDepsAction: true`, a change of `ahooks.refreshDeps` no longer refreshes the entry. The engine emits the event `request:deps-change` instead (its detail has `key`, `params` and `deps`), and the effect chains subscribed to it decide what happens.

## Build and verify

```bash
pnpm --filter @migaia/part-plugin-query-ahooks run fmt
pnpm --filter @migaia/part-plugin-query-ahooks run lint
pnpm --filter @migaia/part-plugin-query-ahooks run typecheck
pnpm --filter @migaia/part-plugin-query-ahooks run typecheck:test
pnpm --filter @migaia/part-plugin-query-ahooks run test
```

Cases run real ahooks in Chromium (`*.test.tsx`); the case without a page runs in Node (`*.test.ts`).
