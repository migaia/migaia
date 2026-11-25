# @migaia/part-plugin-router

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

Router plugin for part hosts. The current location lives in a state namespace called `router`, and blueprints read it like any other state. `router-outlet@1` mounts the blueprint its route table points at into itself; `router-link@1` renders a link and marks itself with `aria-current="page"` on the current page. The entry calls no router method: put the plugin in the project, and routing works once the host has installed it.

## Start here

The router plugin contributes parts, a store and a rule to the catalog, so it is a project member and goes into `defineProject` next to the project's other plugins:

```ts
// partom.config.ts
import { defineProject } from '@migaia/part-host'
import { routerPlugin } from '@migaia/part-plugin-router'

export default defineProject({
  name: 'site',
  plugins: [routerPlugin({ mode: 'history', base: '/app/' }), sitePlugin],
  partom: { blueprints: ['src/blueprints/*.blueprint.json5'] }
})
```

The entry still has three steps: create the host, wait until it is ready, mount.

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from '../partom.config.ts'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

The `site` blueprint holds one outlet and a few links:

```json5
{
  id: 'site',
  version: 1,
  root: {
    tag: 'nav-content@1',
    facets: {
      slots: {
        nav: [
          { tag: 'router-link@1', id: 'home-link', facets: { props: { to: '/', label: 'Home' } } },
          { tag: 'router-link@1', id: 'orders-link', facets: { props: { to: '/orders', label: 'Orders', prefix: true } } },
        ],
        content: [
          {
            tag: 'router-outlet@1',
            id: 'outlet',
            facets: { props: { routes: { '/': 'home', '/orders': 'orders', '/orders/:id': 'order-detail' }, fallback: 'not-found' } },
          },
        ],
      },
    },
  },
}
```

## What it does

- **State:** `router.path` is the current path (without `base` and `#`), `router.params` holds the path parameters the outlet matched, `router.query` holds the query parameters. Writing `router.path` navigates; browser back, forward and edits to the address bar update all three.
- **Outlet:** patterns are made of static segments and `:name` parameter segments, and static segments win. A nested outlet matches only the segments its outer outlet left over. A page change unmounts the old page before mounting the new one. When the target blueprint is not loaded, the outlet reports `ROUTER_TARGET_MISSING` and shows `fallback`.
- **Link:** in `hash` mode the `href` is `#/…`; in `history` mode it is the path under `base`. A plain left click writes `router.path`; a click with Ctrl, Meta, Shift or Alt keeps the browser's default (for example opening a new tab).
- **Rule:** `router.routes` checks outlet route tables: a malformed pattern, or two patterns matching the same paths (such as `/a/:x` and `/a/:y`), is an error.

## Options

| Option | Default | Effect |
|---|---|---|
| `mode` | `'hash'` | `hash` keeps the path after `#`; `history` uses `pushState`, so the server must answer every such path with the same page |
| `base` | `'/'` | Path prefix in `history` mode |
| `scrollReset` | `true` | After a page change, scroll the outlet's scroll container (or the page) to the top |
| `scrollRestoration` | `true` | Keep the browser's scroll restoration on back and forward; `false` sets `history.scrollRestoration` to `manual` |
| `preload` | `false` | When route `loader`s run besides navigation: `'intent'` on link hover or focus, `'render'` when a link renders |

- **Navigation targets and windows:** `router.navigate@1` takes `href`, `mode` (`push`, `replace`, `assign`, `reload`), `query`, `hash`, `state`, `target` and `window`; `router.navigation@1` publishes `{ state, canGoBack }`.
- **Route entries:** `loader` preloads, `action` with `router.submit@1`, `search` validation, route events and `"*"`.
- **Engines:** the built-in engine, or React Router / TanStack Router through their adapter packages, or your own `defineRouterEngine`.

Options can be given in three places, each overriding the one before: host level `createPartHost({ config: { router: {...} } })`, factory parameters `routerPlugin({...})`, project parameters `project.plugin({ router: {...} })`.

Navigation entry, leave guards and route entries: see the [guide](./USEGUIDE.en.md#navigation-and-leave-guards). Navigation arguments, `router.navigation@1`, route entry fields and engines: see [route entries](./USEGUIDE.en.md#route-entries) and [router engines](./USEGUIDE.en.md#router-engines). Other codes: `NAVIGATE_UNSAFE_PATH`, `NAVIGATION_GUARD_FAILED`, `ARGS_INVALID`, `NAVIGATE_HREF_INVALID`, `NAVIGATE_WINDOW_UNAVAILABLE`, `ROUTE_ACTION_MISSING`, `ROUTE_SEARCH_INVALID`.

## Error codes (source `part.router`)

`ROUTER_TARGET_MISSING`: the blueprint a route matched is not loaded. Reported once through the host's `onError`; the outlet shows `fallback` instead, or stays empty without one.
