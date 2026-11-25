# @migaia/part-plugin-query-tanstack

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

A resource engine for part hosts built on TanStack Query v5 (`@tanstack/query-core` and `@tanstack/react-query`, pinned to 5.108.2). Resource bindings, write effects and platform query effects from blueprints all run on one `QueryClient`. Hand-written React parts that call `useQuery` or `useMutation` use the same client, so one query key shares one cache entry.

Page metadata does not change for it: the core options (`staleTime`, `retry`, `pollInterval`, `keepPrevious` and so on) mean the same on the built-in engine and on this one. Options only TanStack has go into the `tanstack` namespace of a query block, for example `networkMode`, `notifyOnChangeProps`, `structuralSharing` or `getNextPageParam` for infinite reads.

## Request layer

### Start here

```ts
import { createPartHost } from '@migaia/part-host'
import { QueryClient } from '@tanstack/react-query'
import { tanstackQuery } from '@migaia/part-plugin-query-tanstack'

/** The application's client: hand-written parts and metadata resources share it. */
const client = new QueryClient()

const host = await createPartHost({
  plugins: [
    tanstackQuery({ client, defaultOptions: { queries: { staleTime: 30_000 } }, devtools: true })
  ]
})
```

`tanstackQuery` takes the resource engine slot `part:resource-engine`, so installing it replaces the built-in engine; swap engines at run time with `host.replace(RESOURCE_ENGINE_PLUGIN, other)`. The plugin also registers the JSON Schema of the `tanstack` namespace, which the contract rule `query.engine-field` and editors use to check field names and values.

### TanStack options on a resource binding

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

Callbacks are written as derive references; the host turns them into functions before the engine sees them: `{ "select": { "$derive": "orders.only-open@1", "args": { "list": { "$value": "" } } } }` (`$value` is the first argument the library passes to the callback).

### Sharing the client with hand-written parts

The engine plugin contributes a root provider in the `client` layer through its plugin body's `reactProviders`. With `@migaia/part-plugin-react` installed, the renderer wraps every mount root in it on its own, with no manual wrapping, so `useQuery` and `useQueryClient` in hand-written parts get the engine's client. The provider mounts `QueryClientProvider` and the restore state of persisted caches (`useIsRestoring`), plus `ReactQueryDevtools` when `devtools: true`.

Only a React root opened outside part mounts that needs the same client takes the definition itself:

```tsx
import { tanstackProvider } from '@migaia/part-plugin-query-tanstack'

/** The same root provider definition the engine plugin contributes (`client` layer). */
const provider = tanstackProvider(enginePlugin)
```

## More

- [Guide](./USEGUIDE.en.md): every option, the engine's extra operations, lifecycle events, persistence and hydration, error codes.
