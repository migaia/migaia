# @migaia/part-plugin-router-tanstack

[中文](./README.md) · [Use guide](./USEGUIDE.en.md)

A router engine for part hosts on TanStack Router v1 (`@tanstack/react-router`, pinned to 1.170.46). The location lives in a TanStack history, in-site navigations go through `router.navigate`, link addresses come from `router.buildLocation`, and the route table of each `router-outlet@1` is matched by TanStack's own matcher. Hand-written React parts can call `useRouter`, `useLocation`, `useNavigate` and `Link` and get the same router the engine drives.

Page metadata does not change for it: route tables, `router.navigate@1`, `router-link@1` and `$route` mean the same on the built-in engine and on this one. Guards, unsaved-change prompts, titles, focus, window targets, `loader` and `action` stay in `@migaia/part-plugin-router`, so swapping engines does not change them.

## Start here

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { tanstackRouter } from '@migaia/part-plugin-router-tanstack'

const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), tanstackRouter({ mode: 'history' }), routerPlugin({ base: '/app' })]
})
```

`tanstackRouter` takes the router engine slot `part:router-engine`, so installing it replaces the built-in engine; swap engines at run time with `host.replace(ROUTER_ENGINE_PLUGIN, other)`.

## Hand-written parts

The plugin declares a `context`-layer root provider (`RouterContextProvider`) through `reactProviders`; with `@migaia/part-plugin-react` installed it wraps every mounted root. The provider renders no TanStack matches: `router-outlet@1` still mounts the pages. Navigations started through TanStack in hand-written parts (`useNavigate`, `Link`) still ask the guards: the engine reports them as a history move and the router plugin restores, asks, then navigates.

## Further reading

- [Use guide](./USEGUIDE.en.md): assembly options, route table translation, the TanStack API coverage table, error codes.
