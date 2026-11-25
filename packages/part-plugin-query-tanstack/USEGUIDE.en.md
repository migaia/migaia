# @migaia/part-plugin-query-tanstack guide

[中文](./USEGUIDE.md) · [README](./README.en.md)

## Request layer

A part host hands reading, caching and writing of resources to a "resource engine". This package is an engine on TanStack Query v5: the host still resolves resource bindings, parameters and platform effects, while TanStack's `QueryClient` owns the read state machine, the cache, retries and serial writes.

### Assembly options

`tanstackQuery(options)` returns the engine plugin. All options are assembly code, so callbacks are plain functions:

| Option | Effect |
|---|---|
| `client` | The application's own `QueryClient`. With it, hand-written parts and metadata resources share one cache; the engine never clears it on dispose. Without it the plugin builds one and clears it after the engine is disposed |
| `defaultOptions` | `{ queries, mutations }` as query blocks (core fields plus the `tanstack` namespace), written with `setDefaultOptions` |
| `queryDefaults` | `[{ resource, options }]`, written with `setQueryDefaults([resource])` |
| `mutationDefaults` | `[{ mutation, options }]`, written with `setMutationDefaults([mutation])` |
| `persist` | `{ persister, maxAge?, buster?, dehydrateOptions?, hydrateOptions? }`, passed to `persistQueryClient`. While restoring, `restoring()` is true and so is `useIsRestoring()` under the provider |
| `hydrate` | Dehydrated state hydrated into the cache when the first engine is created |
| `devtools` | When true the provider mounts `ReactQueryDevtools` (loaded on demand, shown in every environment) |

To change defaults at run time, call `setDefaultOptions` or `setQueryDefaults` on your own `client`.

### How core options map

| Core field | TanStack |
|---|---|
| `staleTime`, `gcTime`, `retry`, `retryDelay`, `select` | Same-named options |
| `enabled` | `enabled` |
| `manual` | `enabled: false`; reads happen only through `fetch` (platform effect `request.run@1`) |
| `pollInterval`, `pollInBackground` | `refetchInterval`, `refetchIntervalInBackground` |
| `refetchOnMount`, `refetchOnFocus`, `refetchOnReconnect` | `refetchOnMount`, `refetchOnWindowFocus`, `refetchOnReconnect` |
| `placeholder`, `initial` | `placeholderData`, `initialData` (value or function) |
| `keepPrevious` | `placeholderData: keepPreviousData`: while an observer reads again it shows its own last data with `placeholder: true`; separate bindings never share it |
| `mode: 'suspense'` | `suspense: true` (the React renderer suspends to a `suspense@1` boundary while `loading`; `QueryErrorResetBoundary` maps to the boundary's `resetOnRetry`, see the part-plugin-react guide) |
| `debounce` | The first read starts only after the entry stayed observed this long; released before, it never reads |
| `throttle` | Reads of one resource start at most once per window; the others wait |
| `loadingDelay` | `loading` is published as `idle` during this time |

When one library option is set both by a core field and in the namespace, the namespace wins.

### The `tanstack` namespace

Field names are TanStack option names: `networkMode`, `retryOnMount`, `queryKeyHashFn`, `staleTime` (also `'static'`), `refetchInterval` (also a function), `refetchOnMount`/`refetchOnWindowFocus`/`refetchOnReconnect` (also `'always'`), `notifyOnChangeProps`, `structuralSharing`, `throwOnError`, `meta`, `initialDataUpdatedAt`, `subscribed`, `suspense`, `persister`, `initialPageParam`, `getNextPageParam`, `getPreviousPageParam` and `maxPages` for infinite reads, and `mutationKey` and `scope` for writes. The engine itself reads `queryKey` (appended to the query key), `infinite` and `combine`.

The full schema is the exported `TANSTACK_NAMESPACE_SCHEMA`. The contract rule `query.engine-field` checks it at edit time; the engine checks again at run time, reports an invalid field once as `ENGINE_OPTION_INVALID` and ignores it, and the read or write still runs.

### Query keys, tags and filters

An entry's query key is `[resource id, params, ...tanstack.queryKey]`, so a hand-written `useQuery({ queryKey: ['orders.list@1', {}] })` hits the same cache entry as the metadata resource. A query's `meta.tags` are the resource's tags. Filter operations such as `invalidate({ tags })` combine resource, entry key, tags and the host predicate into one `predicate`; `type`, `stale` and `fetchStatus` use TanStack's own filter fields. Each call walks the cache once.

### Extra engine operations

Besides the host engine interface the engine offers TanStack-specific operations (type `ITanstackEngine`):

| Operation | TanStack |
|---|---|
| `fetch(entry, signal?)` | `query` / `infiniteQuery` (the library deprecates `fetchQuery`); the caller's abort rejects with the abort reason and leaves the shared read running |
| `prefetch(entry)` | Reads and swallows the failure (`prefetchQuery`) |
| `ensure(entry, { revalidateIfStale })` | Cached data, or one read (`ensureQueryData`) |
| `invalidate(filter, { refetchType, cancelRefetch })` | `invalidateQueries` |
| `refetch`, `cancel`, `reset`, `remove` | `refetchQueries`, `cancelQueries`, `resetQueries`, `removeQueries` |
| `setData`, `getData`, `getState` | `setQueryData` (returns the previous data for rollback), `getQueryData`, `getQueryState` |
| `dataOf(filter)`, `setDataOf(filter, update)` | `getQueriesData`, `setQueriesData` |
| `fetchPage(entry, 'next' \| 'previous')` | `fetchNextPage`, `fetchPreviousPage` |
| `observeAll(entries, listener, combine?)` | `QueriesObserver` (`useQueries` with `combine`) |
| `fetching`, `mutating`, `mutationState` | `isFetching`, `isMutating`, `useMutationState` |
| `resetMutations(filter)` | Removes matching settled writes from the mutation cache |
| `resumePaused()`, `clear()` | `resumePausedMutations`, `clear` |
| `dehydrate()`, `hydrate(state)` | `dehydrate`, `hydrate` (what `HydrationBoundary` does) |
| `restoring()`, `onRestoring(listener)` | Restore state of persisted caches |

Infinite reads pass the page parameter as the second argument of the entry's `load`.

### React root provider

The engine plugin contributes a `client`-layer provider through `reactProviders`, and part-plugin-react wraps every mount root in it, outside the application's `providers` option, so application providers can use `useQueryClient` too. Installing or replacing this plugin mounts every tree again (component state is lost), so install it at startup. `tanstackProvider(plugin)` returns the same definition for React roots outside part mounts.

### Lifecycle events

Events come from TanStack's query and mutation caches, so reads and writes of hand-written hooks on the same client emit them too: a read emits `request:before` when it starts, `query:success` or `query:error`, then `query:settled` and `request:finally`; a write emits `mutation:mutate`, then `mutation:success` or `mutation:error`, then `mutation:settled`. The target is the first segment of the query or mutation key. Cancelled reads emit nothing.

### Environment signals

When the host has the `part.environment` service, the engine wires it into TanStack's `focusManager` (focused and visible) and `onlineManager`. Both managers are process-wide: the last engine created with an environment drives them. Without the service the engine installs event sources that listen to nothing, so, as on the built-in engine, focus and reconnect refetches have no effect.

### Dispose

`dispose()` releases every observation, stops event and environment forwarding and aborts running writes. The last engine of a plugin stops persistence; a client the plugin built is then cancelled and cleared, while an application-owned client keeps its cache.

### Error codes

| Domain | Code | When |
|---|---|---|
| `part.query.tanstack` | `ENGINE_OPTION_INVALID` | A namespace field is not in the schema or its value does not match; reported once, the field is ignored |
| `part.query.tanstack` | `PLUGIN_UNKNOWN` | `queryClientOf` or `tanstackProvider` got a plugin `tanstackQuery` did not create (`TypeError`) |

Library and transport errors stay unchanged, reachable through `errorOf`; aborts carry no code.
