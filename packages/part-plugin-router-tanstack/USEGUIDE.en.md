# @migaia/part-plugin-router-tanstack use guide

[中文](./USEGUIDE.md) · [README](./README.en.md)

A part host hands "how the address changes and which route matches" to a router engine. This package is the engine on TanStack Router v1; the guard chain, in-site path checks, `once` clearing, titles and focus, `assign`/`reload`/window targets, `loader` and `action` stay in `@migaia/part-plugin-router`.

## Assembly options

`tanstackRouter(options)` returns the engine plugin. Options are checked when the plugin is created; an invalid one throws a `TypeError` (`part.router.tanstack` `ENGINE_OPTION_INVALID`) whose message names the option.

| Option | Effect | Default |
|---|---|---|
| `mode` | `history` (`createBrowserHistory`), `hash` (`createHashHistory`), `memory` (`createMemoryHistory`, tests and embedding) | `history` |
| `initialEntries` | Start addresses of `memory` mode, each starting with `/` | `['/']` |
| `caseSensitive` | Case-sensitive matching | `false` |
| `trailingSlash` | `always`, `never`, `preserve` | `never` |
| `viewTransition` | Wrap navigations in `document.startViewTransition` when the browser has it | `false` |
| `wrap` | Component wrapped around the router context (TanStack `Wrap`) | none |
| `context` | Context object hand-written code reads from the router (TanStack `context`) | none |

The path prefix is not an option of this package: the engine reads the router plugin's `base` (`routerPlugin({ base })`) from its context and hands it to TanStack `basepath`. Each host generation gets its own TanStack history and router; disposing the old engine removes its history listeners. In `memory` mode a new generation starts where the previous engine ended.

## Location and navigation

- `$route.path` is the path TanStack parsed (base removed, no trailing `/` except the root); `$route.query` is a string record: the engine installs its own `parseSearch`/`stringifySearch`, so query values are not JSON-parsed.
- `$route.state` is kept under the `partState` key of TanStack's history state; TanStack's bookkeeping keys never reach `$route.state`.
- The engine's `navigate` calls `router.navigate({ to, search, hash, state, replace, mask })`; an aborted signal leaves the address alone. The history state also carries a navigation number (key `partNavigation`) that marks the entries the engine wrote.
- Route masking: the `mask` of `router.navigate@1` and `router-link@1` goes to TanStack route masking; the address bar shows the mask, `$route` reads the real target, and the `router-link@1` `href` is the mask address.
- A `push` or `replace` a hand-written part starts through TanStack (`useNavigate`, `<Link>`, `router.navigate`): the engine registers one blocker on the TanStack history (without `beforeunload`; leaving the page is `page-leave`), stops it before it applies and calls `historyMoved(next, { mode, mask })` in the next microtask, with `mode` taken from the TanStack history action; the router plugin asks the guards and, when they allow it, commits with the same mode, so history gains one entry (none for `replace`) and a mask the hand-written navigation asked for travels as `mask` and still shows in the address bar after the commit. When the guards veto it, the promise hand-written code got from `navigate` settles only when the next navigation completes, as with TanStack's own blockers, so do not wait on it.
- Back, forward, a hash edit, and navigations that skip the blocker with `ignoreBlocker` have already applied: the engine tells its subscribers first, then calls `historyMoved` with `pop`; the router plugin restores, asks the guards and navigates.

## Route table translation

| Metadata (`router-outlet@1` `routes`) | TanStack |
|---|---|
| `"/t/:tenant/w/:workspace"` | `createRoute({ path: '/t/$tenant/w/$workspace' })` |
| Outer outlets match a prefix | Every route gets a `$` child; the rest goes to the inner outlet (`start`, `consumed`) |
| `"/"` | Index route; without `"*"` it also takes other paths as a prefix (as the built-in engine does) |
| `"*"` | Root `$` route: matches when nothing else does, or when only `"/"` matched with segments left; consumes every remaining segment and wins over the outlet `fallback` |
| `blueprint`, `redirect`, `title`, `focus`, `loader`, `action`, `search` | Not given to TanStack: the router plugin handles them (`loader` preloads, `router.submit@1`, `search` checks, `$route.matched`, `router.navigation@1`, route events and the `scrollRestoration` and `preload` options are router plugin features, independent of the engine) |

Each outlet gets one TanStack route tree held by a TanStack router used only for matching; TanStack itself ranks static before param before `$`, and this package sorts nothing.

## Coverage table

`test/coverage-table.ts` lists every public export of 1.170.46 and every member of its option, parameter and return types, 504 rows. Each group is a record typed over `keyof` of the pinned declarations, so `typecheck:test` fails when an upgrade adds or drops a member. Each row is metadata, assembly or excluded (with a reason), and `test/coverage.test.tsx` runs the checks of every row: rows that map to router plugin features drive that feature in a host on the TanStack engine (matched entry, navigation state, route events, `loader` preloads, `search` checks, `action` redirects, the scroll and preload options, the `boundary` layer, masks). No row is pending.

## Error codes

| Domain | Code | When |
|---|---|---|
| `part.router.tanstack` | `ENGINE_OPTION_INVALID` | An assembly option is invalid; a `TypeError` thrown when the plugin is created |

Aborts end as they are, without a code.
