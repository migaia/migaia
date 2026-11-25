# `@migaia/part-plugin-router` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is. It depends on `@migaia/part-plugin-react` (the outlet and the link are React components); `react` and `react-dom` 19.x are peer dependencies.

## Find by scenario

| Your problem | What to write | Section |
|---|---|---|
| Different addresses show different pages | `routes` of `router-outlet@1` | [Route table](#route-table) |
| Mark the current page in a menu | `prefix` of `router-link@1` | [Links and the current page](#links-and-the-current-page) |
| A page needs the order id from the address | `router.params` | [Reading path and query parameters](#reading-path-and-query-parameters) |
| Go to another page after a click | write `router.path`, `router.navigate@1` | [Navigating from an effect](#navigating-from-an-effect) |
| Addresses without `#` | `mode: 'history'` | [Two address modes](#two-address-modes) |
| A page has its own sub-navigation | nested outlets | [Nested outlets](#nested-outlets) |
| Change router options at runtime | `host.configure('router', …)` | [Changing options at runtime](#changing-options-at-runtime) |

## Install

The router plugin contributes `router-outlet@1`, `router-link@1`, the `router` store, the `router.navigate@1` effect and the `router.routes` rule to the catalog. Plugins that contribute catalog content belong in the project, so `partom doctor`, `partom build` and the host in the browser all see the same catalog:

```ts
export default defineProject({
  name: 'site',
  plugins: [routerPlugin(), sitePlugin],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

The entry installs `project.plugin()`; it never fetches a router object or calls anything like `attach`.

## Route table

The keys of `routes` are route patterns and the values are blueprint ids; `fallback` is the blueprint id shown when nothing matches.

```json5
{
  tag: 'router-outlet@1',
  id: 'outlet',
  facets: {
    props: {
      routes: {
        '/': 'home',
        '/orders': 'orders',
        '/orders/new': 'order-create', // static segments win: :id does not take /orders/new
        '/orders/:id': 'order-detail',
      },
      fallback: 'not-found',
    },
  },
}
```

- A pattern starts with `/`; each segment is either static text (letters, digits and `._~-`) or `:name`.
- Matching walks a segment tree, so its cost follows the number of path segments, not the number of routes. When the path is longer than any pattern, the deepest pattern that matches wins.
- The outlet mounts the target blueprint into a fresh element inside itself. A page change unmounts the old page before mounting the new one; the same blueprint with the same parameters is not mounted again.
- The target blueprint must already be loaded (by the remote snapshot or `host.blueprint.load`). If it is not, the outlet reports `ROUTER_TARGET_MISSING` and mounts `fallback` instead.
- When the route table is a literal, the `router.routes` rule checks it at load time: a malformed pattern (`router.routes.pattern-invalid`) or two patterns that differ only in parameter names (`router.routes.pattern-duplicate`) is an error and the blueprint does not load. A `$state` or `$derive` binding is not checked.

## Links and the current page

```json5
{ tag: 'router-link@1', id: 'orders-link', facets: { props: { to: '/orders', label: 'Orders', prefix: true } } }
```

The link renders an `<a>`. Its text is the children, else `label`, else `to`. When the current path equals `to` it writes `aria-current="page"`; with `prefix: true`, paths below `to` such as `/orders/42` count as current too, which suits top-level menus. Style it with the `[aria-current="page"]` selector.

## Reading path and query parameters

After a match the outlet writes the parameters to `router.params`, for example `{ id: '42' }` for `/orders/42`. Query parameters are in `router.query` (`?status=open` gives `{ status: 'open' }`); it is read-only and writes are ignored.

```json5
{ tag: 'order-detail@1', id: 'detail', facets: { props: { params: { $state: 'router.params' } } } }
```

You can also read one entry: `router.params.id` and `router.query.status` give that value directly, and a prop bound to them updates when the address or the params change.

## Navigating from an effect

Writing `router.path` navigates: `hash` mode changes `location.hash`, `history` mode calls `pushState`.

```ts
import { defineEffect } from '@migaia/part-host'

const openOrder = defineEffect({
  id: 'orders.open@1',
  run: (event, ctx) => ctx.state.write('router.path', `/orders/${event.itemKey}`)
})
```

The plugin also ships the effect `router.navigate@1`: it reads the event's `detail.to` and navigates when it is a string. It suits component events that carry the target path themselves, for example a menu component emitting `select` with `detail` `{ to: '/orders' }`:

```json5
{ tag: 'site-menu@1', id: 'menu', facets: { events: { select: { handler: 'router.navigate@1' } } } }
```

## Two address modes

- `hash` (default): addresses look like `https://example.com/#/orders/42`. No server support is needed, which suits static hosting.
- `history`: addresses look like `https://example.com/app/orders/42`, with `base` as the prefix (`/app/` here). The server must answer every path under `base` with the same page, or a reload gets a 404.

Both modes follow browser back and forward (`popstate`, `hashchange`); `router.path` and `router.query` update and the nodes reading them re-render.

## Nested outlets

A blueprint mounted by an outlet may contain another outlet. The inner outlet matches only the segments the outer one left over:

```json5
// inside the orders blueprint
{ tag: 'router-outlet@1', id: 'tabs', facets: { props: { routes: { '/': 'orders-list', '/archived': 'orders-archived' } } } }
```

With `'/orders': 'orders'` in the outer table, `/orders/archived` makes the outer outlet consume `orders` and mount the `orders` blueprint; the inner outlet starts at `archived` and mounts `orders-archived`.

## Changing options at runtime

```ts
await host.configure('router', { scrollReset: false })
```

`configure` rebuilds the router plugin with the merged options and replaces the old one. After the replacement the host rebuilds every mount (mount handles stay the same), and the outlet mounts the same page again for the current `router.path`; component state on the page is lost, so do not treat it as a frequent operation.

## Navigation and leave guards

Every navigation (`router-link@1`, `router.navigate@1`, Feature `router.navigate(to, { replace?, query? })`, route redirects, browser back and forward) goes through one entry: the target and `query.next` must be in-site paths (else `NAVIGATE_UNSAFE_PATH`); the built-in unsaved check comes first (with unsaved sources it opens a confirm dialog `name: 'unsaved'` and allows only on confirm), then guards registered with `router.addGuard(owner, guard)` in order (`owner` is the credential the plugin's `onInstall` received; guards are revoked when the plugin unloads). A throwing guard cancels and reports `NAVIGATION_GUARD_FAILED`; a newer navigation drops an older ask. Back and forward first restore the address, then go once allowed. Writing `router.path` directly takes the same guard and unsaved-confirm path: the address changes only after the guards allow and the navigation commits. A successful navigation clears the `once` namespace.

Arguments of `router.navigate@1`:

| Argument | What it does |
|---|---|
| `to` | In-site path or segment list (next section) |
| `href` | External address, `http:`/`https:` only; `javascript:` and others are refused with `NAVIGATE_HREF_INVALID` |
| `mode` | `push` (default) adds a history entry; `replace` replaces the current one; `assign` and `reload` load the whole page, after asking the guards too |
| `query`, `hash`, `state` | Query parameters, the part after `#`, history state; `state` is read through `$route.state` |
| `target`, `window` | A `target` other than `_self` opens the window synchronously inside this click (through the dom plugin) and resolves `{ window }` with the handle; `window` holds window features (`popup`, `width`, `noopener`, ...). Without the dom plugin it fails with `NAVIGATE_WINDOW_UNAVAILABLE` |
| `scroll` | `false` keeps the scroll position on the page change |
| `mask` | Location the address bar shows (route masking); the real target is kept in history state |

The navigation state is the platform resource `router.navigation@1`: `{ state: 'idle' | 'loading' | 'submitting', canGoBack }`. The router writes each new value straight into the entry readers already hold, at navigation start, commit and failure, so a reader always sees `loading`; it does not rely on invalidation and reload.

```json
{ "tag": "spinner@1", "when": { "$eq": [{ "$resource": "router.navigation@1", "path": "data.state" }, "loading"] } }
```

## Segment targets

`to` of `router.navigate@1` and `router-link@1` may be a segment list; after evaluation every segment is percent-encoded and joined with `/` under a leading `/`:

```ts
{ handler: 'router.navigate@1', args: { to: ['t', { $route: 'params.tenant' }, 'e', { $item: 'id' }] } }
```

A segment that does not evaluate to a non-empty string is refused with `ARGS_INVALID` (`part.router`) and nothing navigates.

## Route entries

A `routes` value is a blueprint id or an entry `{ blueprint?, redirect?, title?, focus? }` (exactly one of the first two; `ROUTE_ENTRY_JSON_SCHEMA`, rule `route.entry`). `redirect` navigates with `replace`; `title` overrides the page title; `focus` (`'heading'` or a part address) is focused after mount.

An entry may also carry three fields:

- `loader: [{ resource, params? }]`: these resources are preloaded in parallel after the guards allow and before the navigation commits. A failed preload is reported with origin `resource`; the page still mounts and reads that resource's error snapshot.
- `action: { handler, args? }`: `router.submit@1 { to?, data, method? }` takes the innermost entry with an `action` on the target path and runs that effect (args: `args` plus `data` and `method`); when the effect returns `{ redirect, mode? }` it navigates there. Without an `action` it fails with `ROUTE_ACTION_MISSING`.
- `search`: JSON Schema the query must match; otherwise the navigation is refused with `ROUTE_SEARCH_INVALID` without asking the guards.

Value references inside `loader.params` and `action.args` are not evaluated while rendering (the outlet's prop schema marks them with `x-part-refs: true`); they are evaluated at navigation time against the target, so `$route` reads where you are going, not where you are. This also holds for an outlet written inside a fragment.

```json
"/orders/:id": {
  "blueprint": "order",
  "loader": [{ "resource": "order@1", "params": { "id": { "$route": "params.id" } } }],
  "action": { "handler": "save-order@1", "args": { "id": { "$route": "params.id" } } }
}
```

The outlet also emits `route:enter`, `route:stay` (same route, other params) and `route:leave` with `{ route, params, path }`; `$route.matched` is the innermost matched route key. The `"*"` route shows when nothing matches and wins over `fallback`.

## Router engines

The router engine owns the location, history, per-outlet matching and link addresses; guards, the unsaved confirm, `loader`/`action`, title and focus stay in the router plugin and serve every engine. Without an engine plugin the built-in engine `part` is used. To use React Router or TanStack Router install the adapter package (`@migaia/part-plugin-router-react-router`, `@migaia/part-plugin-router-tanstack`); to write your own use `defineRouterEngine({ name, create, reactProviders? })`. When the engine sees a navigation its library started itself (such as a hand-written part's navigate hook), it calls `context.historyMoved(next, { mode: 'push' | 'replace', mask? })`: the router asks the guards and, once allowed, calls the engine's `navigate` with that mode and mask; browser back and forward report `{ mode: 'pop' }`. A host takes at most one engine plugin (a second one is refused with part-host's `ROUTER_ENGINE_CONFLICT`); `host.replace('part:router-engine', other)` swaps engines in place, a navigation in flight ends with `false`, guards stay.

The options `scrollRestoration` (default `true`; `false` sets `history.scrollRestoration` to `manual`) and `preload` (`'intent'` preloads on link hover or focus, `'render'` when a link renders, `false` only on navigation) do not depend on the engine.

## Error codes

Source `part.router`: `ROUTER_TARGET_MISSING` (the blueprint a route matched is not loaded; the outlet shows `fallback`), `NAVIGATE_UNSAFE_PATH`, `NAVIGATION_GUARD_FAILED`, `ARGS_INVALID`, `NAVIGATE_HREF_INVALID`, `NAVIGATE_WINDOW_UNAVAILABLE`, `ROUTE_ACTION_MISSING`, `ROUTE_SEARCH_INVALID` (each described above). Invalid options (`mode` not `hash`/`history`, or `base` not a string) are rejected at install with part-host's `PLUGIN_OPTIONS_INVALID`.

## Build and verify

Tests run in real Chromium (vitest browser mode).

```bash
pnpm --filter @migaia/part-plugin-router run fmt
pnpm --filter @migaia/part-plugin-router run lint
pnpm --filter @migaia/part-plugin-router run typecheck
pnpm --filter @migaia/part-plugin-router run test
```
