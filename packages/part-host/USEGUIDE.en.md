# `@migaia/part-host` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is for. The host depends on no DOM or UI framework; to render, also install `@migaia/part-plugin-dom` and a renderer plugin such as `@migaia/part-plugin-react`.

## Find by scenario

| Problem                                                                                  | API                                                 | Section                                                                            |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Load a blueprint and get its issue list                                                  | `createPartHost`, `blueprint.load`                  | [Load a blueprint](#load-a-blueprint)                                              |
| An editor changes one field; do not recompute the whole tree                             | `blueprint.patch`                                   | [Recompute only changed addresses](#recompute-only-changed-addresses)              |
| Give every button the team's default configuration                                       | `defineEnhancer`                                    | [Fill defaults with an enhancer](#fill-defaults-with-an-enhancer)                  |
| A value computed from other state                                                        | `defineDerive`                                      | [Derive values from state](#derive-values-from-state)                              |
| Call an API and write state on click                                                     | `defineEffect`                                      | [Side effects from events](#side-effects-from-events)                              |
| A click in a list row must know which row                                                | `IEffectEvent.itemKey`                              | [List-row events](#list-row-events)                                                |
| `aria-expanded` follows a popup's open state                                             | `behavior.aria.fromState`                           | [State-derived aria](#state-derived-aria)                                          |
| Load a list from an API with loading, empty and error states                             | `defineResource`, `host.resources`                  | [Data resources and models](#data-resources-and-models)                            |
| Write backend APIs as a data table; the host sends every request                         | `defineHttpApi`, `httpApis`                         | [Request layer](#request-layer-interface-tables-interceptors-and-resource-engines) |
| Add an auth header, a signature or a shared retry to every request                       | `defineRequestInterceptor`                          | [Request interceptors](#request-interceptors)                                      |
| Switch to TanStack Query or ahooks without changing page metadata                        | `defineResourceEngine`, `query` block               | [Resource engines and read options](#resource-engines-and-read-options)            |
| Show "N requests loading" in the header, read cached data                                | `query.fetching@1` and the other platform resources | [Platform query resources](#platform-query-resources)                              |
| Toast after a successful request, roll back on failure                                   | `query:*`, `mutation:*` events                      | [Request lifecycle events](#request-lifecycle-events)                              |
| Load the next page at the end of a list; suspend rendering until data is ready           | `mode: 'infinite'`, `'suspense'`                    | [Read modes](#read-modes)                                                          |
| One click changes several places of one state and notifies once                          | `state.patch@1`, `applyStatePatch`                  | [Slice updates](#slice-updates-statepatch1)                                        |
| A step should run when idle, before the next frame or after yielding                     | a step's `schedule`, `defineScheduler`              | [Effect scheduling](#effect-scheduling-a-steps-schedule)                           |
| Cart and session live in your own store; the UI reads and writes it                      | `defineStateStore`, `composeStore`                  | [Bring your own store](#bring-your-own-store)                                      |
| Type hints for addresses and state paths in effects                                      | `IPartTypeRegistry`                                 | [Generated types](#generated-types)                                                |
| The shortest application entry                                                           | `createPartHost`, `host.ready`, `host.mount`        | [Application entry](#application-entry)                                            |
| Give a plugin tunable options that can be set in several places                          | `definePartPluginFactory`                           | [Plugin factories and options](#plugin-factories-and-options)                      |
| Several plugins always install and uninstall together                                    | `definePluginGroup`                                 | [Plugin groups](#plugin-groups)                                                    |
| The CLI and the browser see the same catalog; development members stay out of production | `defineProject`                                     | [Project definitions](#project-definitions)                                        |
| Mount only after the remote version is installed                                         | plugin `ready`, `host.ready()`                      | [Readiness](#readiness)                                                            |
| Change a plugin's options at runtime                                                     | `host.configure`, `host.options`                    | [Changing options at runtime](#changing-options-at-runtime)                        |
| A plugin defines a new kind of catalog entry                                             | `kinds`, `extensions`, `catalog.byKind`             | [Extension kinds](#extension-kinds)                                                |
| A Feature's registration method must know which plugin calls it                          | `owner` of `onInstall`, `assertOwner`               | [Owner credentials](#owner-credentials)                                            |
| An editor lists blueprints, reads their source, finds the blueprint of an address        | `blueprint.list`, `document`, `blueprintOf`         | [Reading loaded blueprints](#reading-loaded-blueprints)                            |
| Remove a plugin; parts depending on it become unavailable                                | `host.unUse`                                        | [Replacing and removing plugins](#replacing-and-removing-plugins)                  |

## Application entry

An application entry has three steps:

```ts
const host = await createPartHost({
  config: { 'part-remote': { env: 'prod' } },
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)],
  onError: (error) => console.error(error)
})
await host.ready()
host.mount(document.getElementById('app'), 'orders-page')
```

- `plugins` takes three kinds of entries: factory call results (`domPlugin()`), plugin groups (`project.plugin()` returns one) and static plugins (`definePartPlugin`). They install in order, and a group expands to its members.
- `config` holds host-level options keyed by plugin name. A key of a plugin that is not installed is ignored until such a plugin installs; a key naming a static plugin is rejected with `PLUGIN_OPTIONS_INVALID` (static plugins have no options).
- The entry fetches no plugin's Features. Plugins that must be waited for declare their readiness, and `host.ready()` waits for all of them; after that `host.mount` can mount blueprints the remote plugin installed.

## Load a blueprint

```ts
import { createPartHost, definePart, definePartPlugin } from '@migaia/part-host'

const app = definePartPlugin({ name: 'orders', parts: [definePart({ id: 'button@1' })] })
const host = await createPartHost({ plugins: [app], onError: (error) => console.error(error) })
const { tree, issues } = await host.blueprint.load(blueprint)
if (tree === undefined) console.table(issues)
```

`load` runs authored rules, applies enhancers per tag, then runs resolved rules. With any error-level issue `tree` is `undefined`; `issues` merges both phases without duplicates. The rule set is every built-in rule of `@migaia/part-contract/doctor` plus plugin `rules`; the host has no option to turn built-in rules off.

## Recompute only changed addresses

```ts
await host.blueprint.patch('orders', [
  { op: 'replace', path: '/root/children/0/facets/props/label', value: 'Refresh' }
])
```

`patch` takes JSON Patch. The host re-enhances only the affected addresses, and mounted renderers receive only the changed nodes.

## Fill defaults with an enhancer

An enhancer is a pure function per tag: it receives a frozen configuration and returns a new one; mutating the input throws `ENHANCER_MUTATED_INPUT`. `after` orders several enhancers, and a cycle throws `ENHANCER_CYCLE` at install. `writes` declares the fields it writes, which rules treat as provided in the authored phase.

```ts
import { defineEnhancer } from '@migaia/part-host'

const defaultSize = defineEnhancer({
  id: 'orders.default-size@1',
  targets: ['button'],
  writes: ['props.size'],
  transform: (config) => ({ ...config, props: { size: 'sm', ...config.props } })
})
```

## Derive values from state

A derive is a pure computation of its args. It cannot read state: the state, routes, resource snapshots or other derives it needs are written in `args` at the reference and evaluated by the reader, which therefore tracks those sources. In `compute(args, { features, signal })`, `features` holds the Features declared in `deps`.

```ts
import { defineDerive } from '@migaia/part-host'

const total = defineDerive({
  id: 'orders.total@1',
  compute: (args: { rows?: { amount: number }[] }) =>
    (args.rows ?? []).reduce((sum, row) => sum + row.amount, 0)
})

// Binding: { $derive: 'orders.total@1', args: { rows: { $state: 'page.rows' } } }
```

- **Cache:** results are memoised by the evaluated args (at most 256 arg combinations per derive; the oldest is dropped beyond that). `cache: { key: ['a'] }` memoises by the listed args only, `cache: { ttl: ms }` recomputes when a read finds the result expired, and `cache: false` computes on every read inside the reader's tracking, which suits derives that read a Feature (for example `part.forms.dirty@1`).
- **Async:** a derive that returns a Promise must declare `async: true`, otherwise it throws `DERIVE_ASYNC_UNDECLARED`. Bindings read the same snapshot as resources, `{ status, data, error }`, and `path` reads the snapshot (`path: 'data.total'`). `signal` aborts when the args change, the entry is dropped, the definition is replaced or the host closes; late results are dropped. Subscription `args` and `then` steps wait for an async derive and take its `data`; a failure goes to the subscription's `catch` with the original error as `$error`.
- **Args check:** with a Standard Schema in `args`, evaluated args that fail it throw `DERIVE_ARGS_INVALID` with the issues in `detail.issues`.

## Side effects from events

An event subscription in a blueprint names an effect. One effect runs its calls serially in arrival order; `ctx.dispatch` only queues, so it never re-enters the running effect. When an effect throws, the host reports once through `onError` (`EFFECT_FAILED`, original error on `cause`). Services an effect needs are declared in `deps` as PH Feature references and read from `ctx.features`.

```ts
import { defineEffect } from '@migaia/part-host'

const reload = defineEffect({
  id: 'reload@1',
  deps: { api: apiPlugin.getFeature('api') },
  run: async (_event, ctx) => ctx.state.write('page.rows', await ctx.features.api.listOrders())
})
```

## List-row events

A template host declares a repeated subtree with `template: { itemKey, items, node }`. Nodes inside a row have the address `<template node address>@item:<key>`. When `host.dispatch` receives such an address, it uses the template node's subscription and passes the key to the effect:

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

The DOM plugin installs one delegated listener on the template host element, however many rows there are.

## State-derived aria

A part writes `{ fromState: 'stateName' }` in `behavior.aria`. The host resolves it to a state path on the resolved node's `ariaStates`: when the blueprint binds the prop of that name with `{ $state }`, the binding's path; otherwise `part.<address>.<stateName>`, seeded with the literal value or `false`. Renderers read these paths tracked and update only the matching `aria-*` attribute when the state changes.

```ts
definePart({
  id: 'disclosure@1',
  behavior: { states: { names: ['expanded'] }, aria: { expanded: { fromState: 'expanded' } } }
})
```

## Custom modifiers and fragments

`defineModifier` defines an event modifier; the DOM plugin runs it in the listener in subscription order:

```ts
const confirm = defineModifier({
  id: 'confirm@1',
  eventKinds: ['dom'],
  placement: false,
  create: () => ({
    handle: (event, next) => {
      if (window.confirm('Sure?')) next()
    }
  })
})
```

`handle(event, next, element)` stops the event by not calling `next`; `next` takes effect once per event and may be called later (for example to debounce); `next(detail)` replaces the detail the effect receives. A modifier with `placement: true` must provide `place(element, args)` to choose where the listener sits; a mismatch throws `MODIFIER_PLACEMENT_MISMATCH`. Modifiers with an `args` schema have their arguments validated at load; failures are `event.modifier-args` issues.

`defineFragment` defines a reusable blueprint fragment:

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

A blueprint node with `tag: 'card@1'` is a usage: `facets.props` are its parameters and `facets.slots` fill its slots. Loading expands fragments first, then validates parameters (failures are `fragment.args` issues), then runs rules and enhancers. A patch on a usage recomputes only the nodes that usage expanded into; replacing a fragment definition recomputes only its usages. Cyclic, too deep or too large fragments make `load` throw.

Both register through `definePartPlugin({ modifiers, fragments })` with the same conflict and replacement rules as parts.

## Data resources and models

`defineResource` declares a data resource: parameter and result schemas, Feature dependencies (`deps`), a load function `load(params, { features, signal })`, and optionally a cache key `key`, extra invalidation `tags`, an empty test `isEmpty`, `paging` and `commands`. Register resources with `definePartPlugin({ resources: [...] })`.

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

Each host has one resource store (`host.resources`, `ctx.resources` in effects). One resource with one set of parameters is one cache entry: it starts loading when first watched (`loading`), becomes `ready` or `empty` on success, and `error` on failure while keeping the previous data. A refresh keeps the status and sets `refreshing`; a superseded load is aborted and its late result dropped. `watch(binding)` observes a `{ $resource, params }` binding: when a `$state` parameter changes it moves to the new entry and keeps showing the old data while the new entry loads for the first time. `read()` has no side effects and may run during render; call `release()` when done. `run(id, command, args)` refreshes the entries whose tags (by default the resource name) meet the command's; `invalidate(tags)` does it by hand. When the plugin providing a resource is replaced, suspended or removed, its entries are dropped and watches re-subscribe; a missing resource shows an error snapshot with `RESOURCE_UNKNOWN`.

`definePartPlugin({ models: [...] })` registers models made with `defineModel`; `host.models.validate(id, value)` (`ctx.models` in effects) validates with the model schema and returns `ok` plus issues by field path. `host.state.seed(path, value)` writes only when the path was never written, for initial state.

## Request layer: interface tables, interceptors and resource engines

Requests on a page are metadata. An API is written as an `http-api` data table; its reads become resources and its writes become effects. The request itself is sent by the transport the application assembles (in the browser, `httpFetchPlugin()` from `@migaia/part-plugin-dom`). The host never calls `fetch`.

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

- The read `list` becomes resource `orders.list@1`; the write `create` becomes effect `orders.create@1`. After a successful write its `invalidates` tags are invalidated, and the next chain step runs only when the re-reads have finished.
- Path placeholders, query parameters and headers are taken from the args as `params` says. `headers` and `query` may use `$request` (method, path, `bodyText`, …) and hand it to a derive, for example to compute a signature.
- Without a transport a request fails with `HTTP_TRANSPORT_MISSING`; installing a transport later makes requests work again. A non-2xx response is `HTTP_REQUEST_FAILED` (with `status`); a result that does not match `result` is `HTTP_RESULT_INVALID`.

### Request interceptors

Interceptors are registered only when the application is assembled, through the plugin body's `interceptors` (a `remote:*` plugin with interceptors fails to install with `INTERCEPTOR_FORBIDDEN`). The stages are fixed: `prepare → auth → sign → observe`, in install order within a stage; responses pass back in reverse order. Materials and pages influence interceptors only through an operation's `meta`.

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
    return retry(request) // at most 3 retries per original request, then REQUEST_RETRY_EXHAUSTED
  }
})
```

### Resource engines and read options

Every read and write of `host.resources` goes through a resource engine. The built-in engine is the default. Installing a `defineResourceEngine({ name, create })` plugin (for example the TanStack Query or ahooks adapter) replaces it as a whole: running bindings move to the new engine, and the old cache is not carried over. A host has at most one engine besides the built-in one; two are `RESOURCE_ENGINE_CONFLICT`.

Resources and bindings may carry a `query` block (on an `http-api` read operation it is written as `engine`; the generated resource carries it like a `defineResource` `query` block, and a binding's own block overrides it field by field). Its core fields mean the same on every engine: `staleTime`, `gcTime`, `retry`, `retryDelay`, `enabled`, `manual`, `pollInterval`, `pollInBackground`, `refetchOnMount`, `refetchOnFocus`, `refetchOnReconnect`, `keepPrevious`, `placeholder`, `initial`, `select`, `debounce`, `throttle`, `loadingDelay`, `mode`. Options only one library has go into that engine's namespace (`query.tanstack`, `query.ahooks`); a namespace the current engine does not read has no effect. Functions in options are always written as `{ $derive, args }`; inside `args`, `$value` is the first argument the library passes to the callback and `$values` is all of them. Focus, network and visibility options read the `part.environment` service of the dom plugin; without it they do nothing and one diagnostic is reported.

The platform effects `query.invalidate@1`, `query.refetch@1`, `query.set-data@1`, `query.fetch-next@1`, `request.run@1` and the others (19 in all) have the same ids and args on every engine. Filters are written `{ resource, params, exact, tags, type, stale, fetchStatus, predicate }`.

### Read modes

A binding's `query.mode` picks how it reads:

- `default`: a normal read.
- `suspense`: the renderer suspends until data is ready. The host side offers two calls. `host.resources.modeOf(binding)` returns the mode synchronously during render (the binding's `mode`, else the resource definition's, else `default`) and starts no read. The watch from `host.resources.watch(binding)` carries `mode` and `settled()`: while the snapshot is `loading`, `settled()` returns one promise, the same one until it resolves with the first snapshot that is not `loading`; otherwise it resolves at once with the current snapshot. Once the watch is released, a pending promise never resolves. The watch's `reset()` resets, through the active engine, the one entry the binding addresses now (the same as dispatching `query.reset@1` for that entry only: data and error are dropped and the entry is read again) and resolves when that read ended; part-plugin-react's `suspense@1` with `resetOnRetry` calls it when an error fallback retries.
- `infinite`: when the resource has cursor paging (an `http-api` operation's `paging`, or descriptor `meta['part.paging']`: `{ param, initial, next: { $derive } }`), it reads page by page and its data is `{ pages, pageParams }`. `query.fetch-next@1` computes the next page param with the `next` derive (`$value` is the last page); when that gives `null` or `undefined`, `hasNext` is `false` and nothing more is read. With a `previous` derive (`$value` is the first page), `query.fetch-previous@1` puts the page before the first one at the start, and `hasPrevious` says whether there is one. The first binding that observes an entry decides its mode.

### Platform query resources

The platform plugin registers seven resources. They are bound like any resource, but the host computes them from the current engine and they never start a read:

| Resource                 | Params                                                | Data                                                                                      |
| ------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `query.fetching@1`       | `{ filter? }`                                         | Number of entries reading now                                                             |
| `query.mutating@1`       | `{ filter?: { mutation, exact, status, predicate } }` | Number of running writes                                                                  |
| `query.mutation-state@1` | `{ filter?, select? }`                                | Write states; each mapped through the `select` derive when given                          |
| `query.data@1`           | `{ target }` or `{ filter }`                          | Cached data of one entry; with a filter, a list of `{ resource, params, key, data }`      |
| `query.state@1`          | `{ target }`                                          | Full snapshot of one entry (`idle` when nothing is cached)                                |
| `query.restoring@1`      | none                                                  | Whether the engine is restoring a persisted cache                                         |
| `query.combine@1`        | `{ resources: [{ resource, params }], combine? }`     | Combined read: once every member is ready, the snapshot list goes to the `combine` derive |

```json
{
  "$resource": "query.fetching@1",
  "params": { "filter": { "resource": "orders.list@1" } },
  "path": "data"
}
```

Their params are read as written (a `$derive` inside is a callback, not evaluated at binding time). After every lifecycle event and every platform query effect, whatever reads them recomputes.

### Request lifecycle events

Reads and writes emit events: `request:before`, `query:success`, `query:error`, `query:settled`, `request:finally` for reads; `mutation:mutate`, `mutation:success`, `mutation:error`, `mutation:settled` for writes; and `request:deps-change`. The platform plugin registers the `event-source` kind and these events' sources (ids such as `query.success@1`), so blueprints validate without the dom plugin. A blueprint subscribes under `events` of any node and narrows to one target with `filter`:

```json
{
  "events": {
    "mutation:success": {
      "filter": { "target": "orders.create@1" },
      "handler": "toast.show@1",
      "args": { "text": "Created" }
    }
  }
}
```

The event detail is `{ target, key?, params?, data?, error?, variables? }`; `target` is the resource id or write id (a resource command is `<resource id>#<command>`). Events are dispatched in a microtask to every subscription loaded at that time; a failing subscription is reported and does not stop the others. Adapter engines emit through `context.emit(event, target, detail)` from their creation context and are delivered the same way.

### Renderer root providers

The plugin body field `reactProviders` (`{ id, order, component }`) is kept by the host per plugin generation. Renderers read it through the core Feature `partCorePlugin.getFeature('reactProviders')`: `list()` gives the providers of every installed, available generation with `plugin` and `remote` (`true` for `remote:*` plugins, which renderers should refuse). Providers are withdrawn when their plugin is removed or replaced and are not listed while it is suspended; `subscribe(listener)` notifies after each of these changes, so mount roots re-wrap.

## Bring your own store

The first segment of a state path is its namespace. `page`, `section` and `part` live in the host's default store; any other namespace is served by a store a plugin registers. Values stay in your store: the host only keeps a cache and a reactive version for each path that was read, to notify bindings, derives and resource parameters.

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
host.state.read('cart.count') // 1: `set` returned count, so it is compared and updated during the write
```

- **Source class:** `source` is required: `context` (state shared by a page or app; effect writes need a `state` grant) or `signals` (state owned by one part instance, written only by that part's own effects under `<namespace>.<part address>`). The built-in `page` and `section` are `context`, `part` is `signals`; `$prop` and `$item` belong to the read-only `props` class, `$resource` to the read-only `resource` class, `$route` to `context`. Any other value makes `defineStateStore` throw `STATE_STORE_INVALID` (TypeError). The class appears in the descriptor manifest (`host.catalog.view().stores()`) and in the `stores` list of `partom doctor --json`; rule `state.source-write` checks writes in metadata.
- **Keys:** the store receives keys without the namespace (`cart.items.0` has key `items.0`). The store states how keys relate: `set` returns the other keys a write changed.
- **Reference contract:** when a value changes, `get` must return a new reference; when it does not, it should return the same one. A store that mutates values in place (mobx style) returns a copy or snapshot from `get`; a store that returns a fresh copy every time provides a structural `equals`, otherwise every comparison counts as a change.
- **Writes outside the host:** with `subscribe(handle, listener)` the host subscribes right after `create`; `listener(keys)` compares those keys and `listener()` every read key. Or keep `ctx.invalidate` from `create(ctx)` and call it after an outside change. Without either, outside writes are not shown. Notifications within one microtask are merged into one comparison.
- **Equality:** `Object.is` first, then the comparator only when the values differ; `equalsBy` picks a comparator by key prefix, longest prefix first. Comparators must be synchronous; a throw or a returned Promise reports `STATE_EQUALS_FAILED` and counts as a change. Equal values keep the old one.
- **Default-store equality:** a plugin listing `stores: [defaultStateStore({ equals, equalsBy })]` sets the comparators of `page`, `section` and `part` (`equalsBy` keys are full path prefixes such as `page.form`); one plugin per host may do this.
- **Asynchronous stores:** `create`, `get`, `set`, `has` and `dispose` may return a Promise. `ctx.state.status(path)` and `status(path)` of the core Feature `state` give `idle`/`loading`/`ready`/`error` plus `refreshing`; `ctx.state.load(path)` waits for the first read issued after the call. Failed reads and writes report `STATE_STORE_READ_FAILED` and `STATE_STORE_WRITE_FAILED`; the cache keeps the old value.
- **Middleware:** `composeStore(store, m1, m2)` calls m1 → m2 → store; a middleware returns only the functions it overrides plus its own `dispose`, and releases run m1, m2, then the store.
- **Handles:** effect contexts carry no handle. A local plugin that needs one references `partCorePlugin.getFeature('stateStores')` in `deps` and calls `handle(namespace)`.
- **Unregistered namespaces:** explicit reads and writes throw `STATE_NAMESPACE_UNKNOWN`; rendering, derives and resource parameters read `undefined` and report once per unregistered period.

## Slice updates: `state.patch@1`

One click often changes several places of the same state: add one to an item's quantity, drop items whose quantity reached zero, move it first, mark the summary dirty. Writing each with `part.set-state@1` notifies readers several times and leaves half-written state when a step fails. The platform effect `state.patch@1` takes these changes as one ordered list of operations and commits them as one transaction:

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

- **Five operations:** `set` (writes `value`, or the value an `update` derive computes), `merge` (shallow-merges an object; a missing target counts as `{}`), `remove` (deletes a key, or the array item located; nothing happens when it is absent), `insert` (adds to an array at `before`/`after`/`index`, appending by default), `move` (moves the item `from` locates to `to`).
- **Locating array items:** `match: { key, value }` finds an item by one of its top-level fields, independent of its position; `at` is a path inside the item. `index` works too, but once an array had an item inserted, removed or moved in the same patch, a later index on it is refused (rule `state.patch-index-after-structural`, at run time `STATE_PATCH_INVALID` with `reason: 'index-after-structural'`): the new position could only be found by counting, which would make one patch's work grow with the array length for every operation.
- **New value from the old one:** `set`'s `update: { derive, args }` calls a sync derive with `args` plus the reserved argument `previous` (the target's current value in the draft, including earlier operations). The derive must be sync (rule `state.patch-update-sync`); a throw is `STATE_PATCH_FAILED` with the original on `cause`.
- **When values are read:** every value reference is evaluated once when the chain reaches the step; applying the operations reads no `$state`, so a later operation does not see an earlier one's write except through `update`'s `previous`.
- **Transaction:** operations apply to a draft; when all succeed the host writes once (at the lowest common ancestor of the targets) and readers hear about it once. A failing operation writes nothing; the error's `detail.op` is its position. Without a real change nothing is written or notified. The effect result is `{ changed }`, read by the next step as `$previous.changed`.
- **One namespace per patch:** `page` and `section` go to the host's default store; `part` goes to the part state backend as the reserved action `patch` (custom reducers never see it); an external store is read first (waiting for an async `get`) and then written with one `set`, a rejected `set` being `STATE_PATCH_FAILED`. `context` namespaces use the same grants as `set-state`, and rule `state.source-write` checks patch paths too.
- **Structural sharing:** each container on a changed path is copied once and every other subtree keeps its reference, so bindings reading only siblings do not recompute. The pure function `applyStatePatch(base, ops, options)` is the one implementation the default store, the default backend and the React backend all call; single-path writes copy through it as well, so writing an array index path keeps the array an array, and writing `undefined` removes the item.

**External store actions.** Domain logic stays in code: each entry of `defineStateStore`'s `actions` is registered as the effect `store.<namespace>.<action>@1`, which metadata calls like any other effect. Args failing the action's `args` schema are `STATE_STORE_ACTION_INVALID` (TypeError), a throwing `run` is `STATE_STORE_ACTION_FAILED` (it reaches the subscription's `catch`); the `signal` given to `run` aborts with the chain or when the store is replaced.

## Effect scheduling: a step's `schedule`

Every step of a chain (the handler, each `then` step, each `catch` step) can carry `schedule`, which decides when the step starts. The host waits for that moment first and only then evaluates the step's `when` and `args`, so `$state` reads the value after the wait.

| Value                                                       | Starts                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| `"sync"` (default)                                          | at once, without the scheduler; the same as writing nothing                |
| `"microtask"`                                               | after the current synchronous code                                         |
| `{ "mode": "task", "priority": "background", "delay": 50 }` | as a prioritized task; `priority` defaults to `user-visible`, `delay` to 0 |
| `"frame"`                                                   | before the next frame                                                      |
| `{ "mode": "idle", "timeout": 2000 }`                       | when the browser is idle, at the latest after `timeout` ms                 |
| `"yield"`                                                   | after giving the main thread back once                                     |

- **Cancellation:** waits carry the chain's signal; a new host generation, an unloaded blueprint or a `restart` trigger keeps queued steps from running, and the chain ends with the unchanged `AbortError` without entering `catch`.
- **Scheduler service:** the host only defines the interface `IPartScheduler` (plugin name `part:scheduler`). The default implementation needs no browser: `microtask` uses `queueMicrotask`, the rest `setTimeout`; `frame`, `idle`, `yield` and task priorities are fallbacks, each (mode, fallback) pair reported once per host as `SCHEDULE_FALLBACK` (a report only; results do not change). `@migaia/part-plugin-dom` installs the browser implementation by default; `defineScheduler` defines your own, two at once are `SCHEDULER_CONFLICT`, and `host.replace(SCHEDULER_PLUGIN, other)` lets waits already started on the old one finish.
- **Long patches yield:** while the page is visible the browser implementation gives built-in long loops a 5 ms budget (`YIELD_BUDGET_MS`): a `state.patch@1` writing `page` or `section` checks the clock every 32 operations and yields once the budget is spent. An abort while yielding writes nothing; when the same state was written elsewhere meanwhile, the patch is applied again on the new value before writing, so that write is kept. The default implementation, external stores and `part` patches never yield.
- **Separate from `transition`:** `transition` decides at which priority `part` writes render, `schedule` when each step starts; in a `transition` chain the time spent waiting counts as part of the chain and `pending` stays `true`.
- **Constraints:** `schedule` takes literals only (rules `schedule.literal`, `schedule.options`); the handler step of a `sync: true` subscription cannot be deferred (`schedule.sync-effect`); a window-opening step cannot be deferred (`navigate.window-first`, `navigate.window-queue`), or the browser blocks the popup after the user activation expired.
- **Native APIs in code:** a custom effect takes the chain's signal from `event.signal` and may call `scheduler.postTask`, `scheduler.yield` or `requestIdleCallback` directly with it; the host does not wrap these APIs.

## Generated types

The `.d.ts` that `partom types` generates fills `IPartTypeRegistry`. Then `ctx.state.read(path)`, `ctx.dispatch(address, event, detail)`, `ctx.part(address).dispatch(...)` and the `host.resources` methods check addresses, state paths, event details and resource parameters; without a generated file they take plain strings and `unknown`.

## Replacing and removing plugins

- `host.use(plugin)` installs a plugin; its parts, rules and implementations enter the catalog.
- `host.replace(name, next)` replaces a plugin with a new generation of the same name; `next` may be a static plugin or a factory call result, and plugin-host restarts its dependents. After replacing a plugin that provides a renderer, part implementations, or runtime implementations registered with its credential, the host rebuilds every mount; the handles `host.mount` returned stay the same.
- `host.unUse(name)` removes a plugin; when `name` is a plugin group, it removes all members in reverse install order. Removing a factory plugin also drops the option patch it accumulated at runtime. Catalog entries of suspended dependents are marked unavailable, and the result's `errors` are also reported through `onError`.
- `host.dispose()` is idempotent and returns the plugin-host disposal result; later calls throw `HOST_DISPOSED`.

## Plugin factories and options

Plugins with options are defined with `definePartPluginFactory`:

```ts
import {
  defineEffect,
  definePart,
  definePartPluginFactory,
  type IPartPluginBody
} from '@migaia/part-host'

/** Options of the notice plugin. */
type INoticeOptions = { readonly durationMs: number; readonly position: 'top' | 'bottom' }

const noticePart = definePart({ id: 'notice@1' })

/**
 * Builds the plugin content from merged options. Options change behaviour; the contributed parts do
 * not depend on them.
 */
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

- Calling `noticePlugin({...})` only records the parameters and returns an install request. At install the host merges the options, validates them with `schema` (optional, a Standard Schema) and calls `setup(options)` to build the plugin. Failed validation is rejected with `PLUGIN_OPTIONS_INVALID`, the issue list on `cause`, and nothing is installed. Required options are checked by `schema`.
- `setup` returns the same content `definePartPlugin` takes (without `name`). Options should only change the behaviour of existing content, never decide which parts or definitions are contributed; then the CLI and the browser see the same catalog whichever layer the options are written in.
- `noticePlugin.getFeature<INoticeApi>('notice')` references a Feature of this plugin, for other plugins' dependencies. The reference resolves by plugin name, so it always reaches the generation currently installed.
- Parameter types are the deep-partial form of the options: objects are optional key by key, arrays and functions as a whole.

A plugin's effective options merge these layers in order, each overriding the one before:

1. the factory's `defaults`;
2. host level `createPartHost({ config: { <plugin name>: … } })`;
3. factory parameters `noticePlugin({ … })`;
4. plugin group parameters, for example `project.plugin({ <plugin name>: … })`;
5. runtime `host.configure(<plugin name>, patch)`.

Plain objects merge key by key, recursively; arrays, functions, class instances and DOM objects replace as a whole; `undefined` in a layer means that layer does not set the value. Merging costs time proportional to the total number of keys in all layers. The same merge is exported as `resolvePluginOptions(layers)`.

```ts
const project = defineProject({ name: 'site', plugins: [noticePlugin({ durationMs: 5000 })] })
const host = await createPartHost({
  config: { notice: { durationMs: 2000, position: 'bottom' } },
  plugins: [project.plugin({ notice: { durationMs: 8000 } })]
})
host.options('notice') // { durationMs: 8000, position: 'bottom' }
```

`host.options(name)` returns a factory plugin's current effective options, and `undefined` for static plugins or unknown names.

## Plugin groups

A plugin group is a set of plugins installed and removed together; it is not a plugin itself:

```ts
import { definePluginGroup } from '@migaia/part-host'

const analytics = definePluginGroup({
  name: 'analytics',
  members: [trackerPlugin(), consentPlugin()],
  params: { tracker: { sampleRate: 0.1 } } // parameters by member plugin name, above each member's own parameters
})
await host.use(analytics)
await host.unUse('analytics') // removes consent, then tracker
```

- A group name may not equal an installed plugin or group name; otherwise `PLUGIN_GROUP_CONFLICT` is thrown and no member is installed.
- A `params` key naming a static member is rejected with `PLUGIN_OPTIONS_INVALID`.
- Removing one member alone drops it from the group; when every member is gone, the group is forgotten.

## Project definitions

`defineProject` collects the plugins that contribute catalog content in one place. The client entry and the partom CLI read the same definition, so both see the same catalog:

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

- `plugins`: in install order, the plugins that contribute parts, definitions, rules, resources, models or stores. Renderer plugins such as dom and react, and the remote plugin, contribute no catalog content and are written in the entry.
- `dev`: members installed only in development and demo environments, such as the in-site editor and panel plugins that depend on it.
- `partom`: CLI settings, kept as given; part-host does not read them.
- `project.plugin(params?, { dev? })` returns a plugin group named after the project. `params` gives parameters by member plugin name, above each member's own factory parameters and host config; a key that is not the name of a factory member throws `PROJECT_PARAMS_UNKNOWN` at once. With `{ dev: true }` the `dev` members install after `plugins`.
- Parameters are typed: in `project.plugin({ router: { mode: 'history' } })`, `router` can only be a factory member's name, and its value is the deep-partial form of that member's options.

## Readiness

A plugin declares its readiness with `ready(features, signal)` in its definition; it is called once after `onInstall`, and the returned Promise completing means this generation is ready. A plugin without `ready` is ready once installed.

```ts
definePartPlugin({
  name: 'session',
  features: { session: defineFeature(() => new SessionClient()) },
  ready: (features) => (features.session as SessionClient).restore()
})
```

- `host.ready({ timeoutMs? })` waits for every plugin installed at call time. When a plugin is replaced during the wait it waits for the new generation instead; removed plugins are no longer waited for.
- When a plugin's `ready` fails, the host reports `PLUGIN_READY_FAILED` once through `onError` (original on `cause`), and `host.ready()` rejects with `HOST_NOT_READY`, an `AggregateError` whose `errors` hold the original failures in install order.
- With `timeoutMs`, if plugins are still pending when time runs out, `host.ready()` rejects with `HOST_READY_TIMEOUT` and the message names them; their readiness continues in the background.
- `host.readiness()` returns, in install order, the state of each plugin's current generation: `{ name, status: 'pending' | 'ready' | 'failed' }`.

## Changing options at runtime

```ts
await host.configure('notice', { position: 'top' })
```

`configure` merges the patch into the plugin's runtime layer (repeated calls accumulate), calls `setup` again with the merged options and replaces the old generation. Dependents restart following plugin-host rules; when the replaced plugin provides a renderer, part implementations or registered runtime implementations, the host rebuilds every mount and the mount handles stay the same. If the new options fail validation, the old generation and options stay in effect. Calling it for a static plugin or an unknown name is rejected with `PLUGIN_OPTIONS_INVALID`.

Restarts and rebuilt mounts lose component state, so `configure` suits infrequent settings changes, not data that changes every second; such data belongs in state.

## Extension kinds

A plugin can declare a new definition kind and let itself or other plugins contribute definitions of it. The platform plugin declares `event-source` this way (the dom plugin only contributes DOM event sources), and the dom plugin declares `motion-preset`:

```ts
definePartPlugin({
  name: 'widgets',
  kinds: { 'widget-template': { required: ['layout'] } }, // beyond the common fields, this kind requires layout
  extensions: [
    {
      descriptor: { kind: 'widget-template', id: 'kpi-card@1', layout: 'grid' },
      value: renderKpiCard
    }
  ]
})

host.catalog.byKind('widget-template') // available definitions of the kind, in registration order
host.catalog.providerOf('kpi-card@1') // 'widgets'
```

- Each kind has exactly one owner plugin; another plugin declaring the same kind fails to install (`KIND_CONFLICT`). Other plugins contribute such definitions through `extensions` only.
- Every definition in `extensions` is validated against its kind's requirements and then registered like a built-in definition, taking part in conflict detection, the capability manifest and rule checks. `value` is the runtime content stored with the definition.
- `byKind` lists available definitions only (a suspended plugin's definitions are unavailable), at a cost proportional to the result size.

## Owner credentials

When installing each plugin generation, the host issues a credential and hands it to the plugin as the third argument of `onInstall`. When a Feature offers a registration method (such as the dom plugin's `events.registerSource` or the editor's `registerPanel`), callers pass that credential as `owner`, and the method checks it with `assertOwner(owner)`:

```ts
import { assertOwner, type IPluginOwner } from '@migaia/part-host'

class PanelRegistry {
  readonly #panels = new Map<string, { readonly owner: string; readonly title: string }>()

  register(owner: IPluginOwner, id: string, title: string): () => void {
    assertOwner(owner) // throws OWNER_INVALID unless the host issued it to a live generation
    const current = this.#panels.get(id)
    if (current !== undefined && current.owner !== owner.name) throw panelDuplicate(id) // this package's own coded error
    const entry = { owner: owner.name, title }
    this.#panels.set(id, entry)
    return () => {
      if (this.#panels.get(id) === entry) this.#panels.delete(id)
    }
  }
}
```

- Only `name` is readable on a credential; a hand-written `{ name: 'x' }` is not one. Once a plugin generation is released, its credential becomes invalid.
- A new generation of the same plugin registering the same name counts as the same owner by `owner.name` and replaces the earlier entry; owners with different names registering the same item get the registry's own duplicate error code.
- When a plugin that registered runtime implementations with its credential is replaced, the host rebuilds the mounts so the new implementations take effect.
- Registrations that implement a catalog descriptor (such as event sources) also require the descriptor to come from the same plugin; runtime-only registrations (such as motion engines) need only the credential.

## Reading loaded blueprints

Editors and debugging tools read the host's blueprints with three methods:

```ts
host.blueprint.list() // [{ id: 'site', version: 3 }, …] in load order
host.blueprint.document('site') // current authored document (patches applied), undefined when not loaded
host.blueprint.blueprintOf('site/outlet') // id of the blueprint holding a static address, for example 'site'
```

`document` returns the authored document, not the enhanced tree; the in-site editor's JSON5 view and the remote editor sync both read it.

## Host interfaces for remote delivery and development inspection

- **Load a new version:** `host.blueprint.update(document)` compares versions and reprocesses only addresses whose configuration groups or child lists changed (plus the parents of added or removed nodes); a changed root tag reprocesses everything; a version with an error leaves the current one in place; an unknown id behaves like `load`.
- **Capability manifest:** `host.catalog.manifest(build)` returns `{ format: 1, build, definitions, renderers }` with every available definition (suspended plugins excluded) and the renderer names, for the client delivery check.
- **Effect tiers:** a `restricted` effect's ctx has only `resources.run`, `state.read/write`, `dispatch` and `part()`; `features` and `models` are empty. Allowed commands and state path prefixes live in the definition's `meta['part.grants']` (`{ resources: ['orders@1:create'], state: ['page.form'] }`), set by the plugin that installs it; anything else is refused with `EFFECT_FORBIDDEN` and reported once. An `isolated` effect goes to the runner registered with `setIsolatedRunner` on the `effect` Feature, or is refused with `EFFECT_ISOLATION_UNAVAILABLE`.
- **Diagnostic context:** after `host.diagnostics.setContext({ version, snapshot })`, `onError(error, info)` receives `{ address?, context }` as its second argument; the error object is unchanged.
- **Development trace:** the core Feature `trace` offers `steps`, `events`, `addresses`, `resolved` and `subscribe`. It records only under the `development` condition (vitest, `bun build --conditions=development`, a Vite dev server); production builds (`bun build --production` or `NODE_ENV=production`) resolve to a no-op and carry no recorder code. Each derive computation is recorded under `$derive:<derive id>` with the evaluated args in `detail.args`.
- **Replacing definitions:** after `host.replace` or `unUse` changes a derive, enhancer or effect, cached derive values are dropped, addresses using the enhancer are re-enhanced and the next effect run uses the new definition.

## Catalog change subscription

`host.catalog.subscribe(listener)` reports, after every plugin mutation (`use`, `unUse`, `replace`, `configure`), the net set of definitions added, replaced and removed:

```ts
const stop = host.catalog.subscribe((change) => {
  for (const entry of [...change.added, ...change.replaced])
    palette.put(entry.id, host.catalog.get(entry.id))
  for (const entry of change.removed) palette.drop(entry.id)
})
```

- At most one event per mutation; rolled-back mutations and unchanged generations emit nothing. When both sides carry a `revision` (content hash) it decides replacement, otherwise object identity does.
- Events arrive on the host's serial queue after mounts received their change sets; `sequence` starts at 1; the initial install of `createPartHost` emits nothing.
- No replay: read the catalog first, then apply events by `id`. A failing listener is reported once as `CATALOG_LISTENER_FAILED`. Keep listeners short; they delay later `load` and `patch` calls.
- A plugin generation listing one `id@major` twice is rejected with `DEFINITION_DUPLICATE`.

## Unloading a blueprint

`await host.blueprint.unload(id)` unmounts the blueprint's mounts in reverse creation order and removes it, returning `{ blueprintId, unmounted }`. State values stay; later `patch` calls reject with `BLUEPRINT_UNKNOWN`. A throwing renderer cleanup still removes the blueprint; `unload` then rejects with `BLUEPRINT_UNLOAD_FAILED` (an `AggregateError`). Running subscriptions are aborted.

## Conditions, arguments and chains

Nodes and subscriptions describe when to run, with what, and what comes next; the host evaluates them at dispatch:

- `when`: a node condition (renderers create or unmount the subtree; events of hidden nodes are dropped) and a subscription condition (false skips the whole chain). Conditions combine `$not`, `$and`, `$or` (short-circuit) and the comparisons `$eq`, `$in`.
- `args`: value references at any depth (`$state`, `$derive` with its own `args`, `$item`, `$event`, `$resource`, `$route`; in chains also `$origin`, `$previous`, `$error`) and `$merge` of objects. Effects read a frozen `event.args`; `event.detail` is unchanged.
- `into`: `{ pending: true }` while running, then `{ pending: false, result }` or `error`.
- `then` steps run in order with their own `when` and `args`; a failure of the handler or any step enters `catch`: one step, or a list of steps run in order, each with its own `when` and all able to read `$error`, `$previous` being the result of the step before it; catch steps carry no `then`/`catch` of their own. A failing catch step is reported as `CHAIN_STEP_FAILED` (its error on `cause`), the steps after it do not run, nothing catches it again, and the original failure is then reported once as before. Unhandled failures are reported as before (`CHAIN_STEP_FAILED` for steps) and `dispatch` rejects with them.
- Unloading the blueprint, a `patch` replacing the subscription, the node condition turning false or disposal aborts the run's `event.signal`; its result is dropped and `into.pending` returns to `false`.

## Platform plugin `part:platform`

`createPartHost` installs it first. It provides the platform effects `part.invalidate@1` (finishes after the re-reads), `part.set-state@1`, `part.read@1`, `part.confirm@1`, `part.dialog.resolve@1`, `part.form.submit@1`, `part.form.reset@1`, the derives `part.dialog.ready@1` (args `{ args: { $state: 'dialog.args' }, values: { $state: 'dialog.values' } }`), `part.forms.dirty@1`, and the in-memory namespaces `dialog` and `once`.

The confirm dialog has no built-in look: the host wraps the confirm fragment (`confirmFragment`, default `confirm-dialog@1` from the shadcn plugin) in a synthetic blueprint and mounts it into a plain container the dom plugin provides. The fragment answers with `part.dialog.resolve@1` `{ choice, values }`; cancel is `choice: null`. Branch with `when: { $eq: [{ $previous: 'choice' }, 'confirm'] }`. One dialog at a time, the rest queue; without a container or fragment the effect rejects with `DIALOG_UNAVAILABLE`. Change the fragment with `host.configure('part:platform', { confirmFragment })`.

## Command materials

`defineCommandMaterials({ catalog, transport })` turns the contract command table into plugin `part:commands`: reads become resources `cmd.<name>@1` (tagged with the bare command name), writes become effects `cmd.<name>@1`, all calling the `transport` Feature's `call(name, input, signal)`. Writes add a fresh idempotency key and `expectedVersion` (argument, subscription `version` or form version; none rejects with `COMMAND_INPUT_INVALID` without a request) and after success invalidate their `invalidates` and wait for the re-reads, so the next chain step sees new data. `x-secret` output fields skip `into` and go to `once` only. Plugin effects call the same transport through Feature `commands`. A subscription whose handler is a paged read id reads the next page and appends it to `data.items`.

## Forms and unsaved changes

Renderers call `host.forms.mount(node)` for nodes with `form`: a changing `initial` resets `values` and `saved`; `submit()` runs the form effect and writes `saved` and `issues`. Guarded forms (`guard: true`) and sources registered with `host.forms.track(key, { isDirty, label, subscribe })` form the unsaved set read by `host.forms.dirty()` and the derive `part.forms.dirty@1`.

## In-memory namespaces

`memoryStateStore(namespace, source)` is a non-persisted in-memory namespace (backed by `MemoryTree`: dot-path reads and writes, parents copied on write, writing `undefined` removes the key); put it in a plugin's `stores` and read and write it through `host.state`, with nested paths consistent. The platform's `dialog` and `once` and studio's `studio` namespace use it.

## Node hooks

`defineHook({ id, type, args, result?, events?, actions?, async?, deps?, react })` defines a node hook; a plugin body lists it in `hooks`. A node writes `hooks: [{ as, use, args? }]` and the renderer calls them in order:

- `$hook: '<as>'` (with an optional `path`) reads the result; inside a render it reads that render's value, in a chain the value the last commit wrote to the result table.
- `hook:<as>.<event>` subscribes to an event the hook emits; `$event` is its detail.
- `part.hook.call@1 { node?, as, action, args? }` calls a hook action; the args are checked against the action schema, and a mismatch is `HOOK_ARGS_INVALID`.
- A subscription's `concurrency: 'parallel' | 'queue' | 'restart' | 'exhaust'` decides what a new trigger does while a run is going; the derive `part.subscription.pending@1` reads whether a subscription is running (for a submit button's `disabled`). A queue holds at most 100 triggers; a full queue reports `SUBSCRIPTION_QUEUE_FULL`.

The host never calls a hook: it keeps each node instance's result and action tables (`host.hooks`), and the renderer calls `react` inside the component and writes back. The React renderer's built-in `react.*@1` hooks are described in part-plugin-react.

## Part state backend

A node can declare `state: { reducer?, initial? }`. `initial` is evaluated once when the instance mounts and wins over a prop seed of the same name; `reducer` names a `defineReducer({ id, actions, reduce })` whose `reduce` must be pure. A subscription dispatches with `part.dispatch@1 { node?, type, payload? }`: `assign` (`{ path, value }`) is the built-in path assignment, any other type must be declared in the reducer's `actions` (otherwise `HOOK_ARGS_INVALID`), and a throwing `reduce` reports `STATE_REDUCER_FAILED` with the state unchanged. `$state: 'part.<instance>.<field>'` reads it and `part.set-state@1` writes it (as an `assign`).

A replaceable backend holds `part` state (`host.partState`):

- The default backend uses the host's own store and has no transitions: a subscription's `transition` is ignored, the chain runs as usual and each host reports `TRANSITION_UNSUPPORTED` once.
- `definePartStateBackend({ create(context) })` installs another backend (the plugin name is fixed to `part:state-backend`; two at once is `STATE_BACKEND_CONFLICT`). The React renderer's `reactPartState()` is such a backend and must be installed together with `reactPlugin`.
- A backend's `dispatch(instance, action, run)` receives the chain run a write belongs to (`run.signal` is that subscription run's abort signal, the same `event.signal` every step of the chain sees); a backend with transitions uses it to put only that chain's writes into the transition.
- Renderers call `host.partState.mount`/`unmount` when an instance mounts and unmounts; studio and devtools read snapshots through `host.partState.snapshot`.

## Persisted state

`defineStateStore({ namespace: 'prefs', source: 'context', persist: 'local' })` gives an in-memory namespace kept in the dom plugin's local storage under `part.state.<namespace>.<user id>` (user from `data.user.id` of `cmd.auth.me@1`). Unknown users stay in memory; read and write failures report `STATE_PERSIST_FAILED` and keep the memory value.

## The global error exit and `part:error`

The host has one error exit: every report carries an origin (`native`, `render`, `boundary`, `effect`, `resource`, `host`, given by the report point) and a node address, and goes to `createPartHost({ onError })`. The second argument of `onError(error, info)` is `{ source, address }`; old callbacks that read only the first argument keep working. Connect a reporting service such as Sentry here.

Metadata handles errors through the platform event `part:error`, for example to show a toast:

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

- It is dispatched only to subscriptions on the root node of mounted root blueprints, in mount order; a loaded but unmounted blueprint does not respond.
- `$event.error` is a summary (`name`, `message`, `source`, `code`), without the original object or `stack`.
- At most 20 dispatches per host per second; the excess is summed into one `ERROR_EVENTS_DROPPED` report (`detail.dropped`) when the second ends. `onError` is not limited.
- A failing effect of a `part:error` subscription is reported to `onError` only and is not dispatched again, so it cannot recurse.
- Native browser errors are turned on with the dom plugin's `captureNativeErrors`; other global listeners are written as `type: 'events'` hooks.

## Writing a resource entry directly

`host.resources.setData(id, params, data)` replaces the data of one cached entry through the active resource engine; readers see the new value at once and nothing is re-read. An entry nobody read yet is left alone (its first read loads the current value). Plugins use it to push their own state to readers, for example the router's `router.navigation@1`. An id outside the catalog is refused with `RESOURCE_UNKNOWN`.

## Error codes

Source `part.host`: `ERROR_EVENTS_DROPPED` (previous section), `BOUNDARY_RENDERER_UNSUPPORTED` (the renderer does not support a node's `boundary` layer, which is ignored; reported once per host), `ROUTER_ENGINE_CONFLICT` (two router engine plugins installed), `CATALOG_CONFLICT`, `ENHANCER_CYCLE`, `ENHANCER_MUTATED_INPUT`, `DERIVE_ASYNC_UNDECLARED`, `DERIVE_ARGS_INVALID`, `EFFECT_FAILED`, `RENDERER_MISSING`, `RENDERER_DUPLICATE`, `HOST_DISPOSED`, `BLUEPRINT_UNKNOWN`, `MODIFIER_PLACEMENT_MISMATCH`, `RESOURCE_UNKNOWN`, `RESOURCE_COMMAND_UNKNOWN`, `MODEL_UNKNOWN`, `ARGS_INVALID`, `EFFECT_FORBIDDEN`, `EFFECT_ISOLATION_UNAVAILABLE`, and the store-related `STATE_*` codes (see [Bring your own store](#bring-your-own-store)). Hook and part state codes: `HOOK_*` and `SUBSCRIPTION_QUEUE_FULL` (see [Node hooks](#node-hooks)); `STATE_BACKEND_CONFLICT`, `STATE_REDUCER_FAILED`, `TRANSITION_UNSUPPORTED` (see [Part state backend](#part-state-backend)); `HANDLE_UNKNOWN` (the renderer's handle table has no such handle name, usually because its hook unmounted). Slice update and scheduling codes: `STATE_PATCH_INVALID`, `STATE_PATCH_TARGET_MISSING`, `STATE_PATCH_FAILED`, `STATE_STORE_ACTION_INVALID`, `STATE_STORE_ACTION_FAILED`, `SCHEDULER_CONFLICT`, `SCHEDULE_FALLBACK` (see [Slice updates](#slice-updates-statepatch1) and [Effect scheduling](#effect-scheduling-a-steps-schedule)). Assembly codes:

- `PLUGIN_OPTIONS_INVALID`: the merged options failed the factory's `schema`, or options were given to a static plugin (host `config`, group parameters or `configure`). Nothing is installed or changed; issues are on `cause`.
- `PLUGIN_GROUP_CONFLICT`: a plugin group has the name of an installed plugin or group; no member is installed.
- `PROJECT_PARAMS_UNKNOWN`: a key of `project.plugin(params)` is not the name of a factory member; thrown at the call.
- `HOST_NOT_READY`: `host.ready()` failed because at least one plugin's `ready` failed; an `AggregateError` with the original failures in `errors`, in install order.
- `HOST_READY_TIMEOUT`: `host.ready({ timeoutMs })` timed out; the message names the pending plugins, and readiness continues in the background.
- `PLUGIN_READY_FAILED`: one plugin generation's `ready` failed; reported once through `onError` with the original on `cause`.
- `KIND_CONFLICT`: another plugin already owns this extension kind.
- `OWNER_INVALID`: a registration method received an `owner` the host did not issue, or one from a released generation.

Errors during plugin install are wrapped by plugin-host as `PLUGIN_INSTALL_FAILED` with the original on `cause`.

## Build and verify

```bash
pnpm --filter @migaia/part-host run fmt
pnpm --filter @migaia/part-host run lint
pnpm --filter @migaia/part-host run typecheck
pnpm --filter @migaia/part-host run test
```

## Using i18n (`defineMessages`, `defineLocales`, `part.locale.set@1`, `part.i18n.error@1`)

Contribute catalogs with `defineMessages` and configure app locales with `defineLocales`. Bind `{ $t: 'ns:key' }` in blueprints, switch locales via `part.locale.set@1`, and format server refusals with `part.i18n.error@1`.
