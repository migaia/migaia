# @migaia/part-plugin-router-react-router

[中文](./README.md) · [Guide](./USEGUIDE.en.md)

A router engine for part hosts backed by React Router's data router (supports `react-router` 8 and later, peer range `>=8`; the repository pins 8.5.2, and 7.x or earlier is not supported). The location, history, route matching for each `router-outlet@1` and link addresses run on React Router. Guards, the unsaved-changes prompt, titles, focus, window targets, `loader` and `action` stay in `@migaia/part-plugin-router`, so swapping the engine does not change them.

Blueprints need no rewrite: route tables stay in `router-outlet@1` `routes`, navigation stays `router.navigate@1`, and the location is still read with `$route`.

## Start here

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { reactRouterEngine } from '@migaia/part-plugin-router-react-router'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), reactRouterEngine(), routerPlugin({ base: '/app/' })]
})
```

`reactRouterEngine` takes the router engine slot `part:router-engine`, so installing it replaces the router plugin's built-in engine; swap engines at run time with `host.replace(ROUTER_ENGINE_PLUGIN, other)`. The path prefix comes from the router plugin's `base` option; the engine has none of its own.

## Sharing the router with hand-written parts

The engine plugin contributes a `context`-layer root provider through `reactProviders`, and the renderer wraps every mount root in it. The provider mounts React Router's `RouterProvider` with the part tree as the data router's only route, so `useLocation`, `useNavigate`, `<Link>`, `<NavLink>`, `useSearchParams` and `useBlocker` in hand-written parts all work on the same router. Navigations started by hand-written parts (`<Link>`, `useNavigate`, going back) pass the router plugin's guards too.

## Further

- [Guide](./USEGUIDE.en.md): the three modes, every option, matching rules, the APIs hand-written parts can use, error codes and limits.
