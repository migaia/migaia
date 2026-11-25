# @migaia/part-plugin-router-react-router guide

[中文](./USEGUIDE.md) · [README](./README.en.md)

## What the engine owns

The part host's router plugin hands "how the address changes and which route matches" to a router engine. This package's engine builds a React Router data router and owns:

- the current location (`$route` `path`, `query`, `hash`, `state`);
- history: `push`, `replace`, back and forward;
- route masking: the `mask` of `router.navigate@1` and `router-link@1` goes to React Router's `mask`; the address bar shows the mask, `$route` reads the real target, and the `router-link@1` `href` is the mask address;
- route matching for every mounted `router-outlet@1`;
- the `href` of `router-link@1`.

Guards and the unsaved-changes prompt, `once` clearing, titles and focus, `assign`/`reload`/window targets, `loader` preloads and `action` stay in the router plugin, so swapping the engine does not change them.

## Assembly options

`reactRouterEngine(options)` returns the engine plugin. Options are checked when the plugin is created; an invalid one throws a `TypeError` (`part.router.react-router` `ENGINE_OPTION_INVALID`).

| Option | Effect |
|---|---|
| `mode` | `browser` (default, `createBrowserRouter`, path in the address bar), `hash` (`createHashRouter`, path after `#`), `memory` (`createMemoryRouter`, leaves the address bar alone; for tests and embedding) |
| `window` | Window the `browser` and `hash` routers use (an iframe's window, say); refused in `memory` mode |
| `initialEntries` | `memory` only: the history entries to start with (paths or partial locations) |
| `initialIndex` | `memory` only: index of the starting entry, a non-negative integer |
| `viewTransition` | When true, every navigation wraps the page update in `document.startViewTransition` |
| `useTransitions` | Passed to `RouterProvider`, so router updates apply in React transitions |

The path prefix is not an engine option: `browser` mode uses the router plugin's `base` (for example `routerPlugin({ base: '/app/' })`) as React Router's `basename`; `hash` and `memory` modes use no prefix, like the built-in engine. Every other React Router factory option (`dataStrategy`, `patchRoutesOnNavigation`, `hydrationData`, `getContext`, `future`, `instrumentations`, `basename`) is refused: data runs through resources and effects, route tables come only from metadata, and there is no server rendering.

## How route tables match

Each outlet's table is registered on its own and matched with React Router's ranked matcher (ranked once when the table changes, then a linear scan per match):

| Metadata route key | Match |
|---|---|
| `/orders/:id` | React Router route `/orders/:id/*`: the outlet matches a prefix, nested outlets match the rest |
| `/` | `/*`: matches when no more specific route does |
| `*` | Matches when nothing matched, or when only `/` matched with segments left over, and consumes every remaining segment; it wins over the outlet's `fallback` |

Matching is case-sensitive, like the built-in engine. Params never contain React Router's `*`. `redirect`, `title`, `focus`, `loader`, `action` and `search` are handled by the router plugin, not the library.

## What hand-written parts can use

The provider renders the part tree as the data router's only route (id `part-root`, path `*`) inside `RouterProvider`. Hand-written parts can use:

- reading the location: `useLocation`, `useNavigationType`, `useSearchParams`, `useHref`, `useResolvedPath`, `useMatch`, `matchPath`, `useInRouterContext`;
- navigating: `useNavigate`, `<Link>`, `<NavLink>`, `useLinkClickHandler`, `<Navigate>`, the `useSearchParams` setter;
- blocking: `useBlocker` (it also blocks the engine's own navigations; after `proceed()` the move completes through the guards as usual);
- masks: the `mask` of `useNavigate` and `<Link>`;
- helpers: `createPath`, `parsePath`, `generatePath`, `resolvePath`, `createSearchParams`, `matchRoutes`.

A navigation started by a hand-written part is not the engine's own. The engine registers one blocker on the data router: a `push` or `replace` React Router starts itself (`useNavigate`, `<Link>`, `<Navigate>`, the `useSearchParams` setter) is stopped before it applies and handed to the router plugin's `historyMoved(next, { mode, mask })` in the next microtask, with `mode` taken from React Router's navigation type; the router plugin asks the guards and, when they allow it, commits with the same mode, so history gains one entry (none for `replace`) and a mask the hand-written navigation asked for travels as `mask` and still shows in the address bar after the commit. Browser back and forward have already applied: the engine tells its listeners first, then hands the move over as `pop`; the router plugin restores the committed location, asks the guards and navigates when they allow it.

React Router honours one blocker per router (the last one registered). While a hand-written part's `useBlocker` is mounted it decides instead: navigations the library starts are no longer stopped by the engine, they apply and reach the router plugin as `pop`, so the guards are still asked but history keeps one extra entry of the committed location; React Router warns in the console that two blockers are registered.

Not usable: `useParams` and `useMatches` see only the provider route (params are `{ "*": rest of the path }`), so read outlet params from `$route.params`; `<Outlet>` and `useOutlet` have no child routes; `useLoaderData`, `useActionData`, `useFetcher`, `<Form>`, `useSubmit` and `useRevalidator` have no route data (data runs through resources, submissions through `router.submit@1`); `ScrollRestoration` is replaced by the router plugin's scroll options; server, framework-mode and RSC APIs do not apply. The full row-by-row export coverage table lives in `test/coverage.ts`.

## Errors

| Domain | Code | When |
|---|---|---|
| `part.router.react-router` | `ENGINE_OPTION_INVALID` | An assembly option is not one of this adapter's, `mode` is invalid, a `memory`-only option is used in another mode, `window` is given in `memory` mode, or a value has the wrong shape; `TypeError` |

Render errors never reach React Router's error page: the provider route's error boundary rethrows them to the part boundaries and the host's `onError`.

## Limits

- While a hand-written `useBlocker` is mounted, navigations the library starts are handled as `pop` (see above) and history keeps one extra entry.
- A hand-written mask outside `basename` is put back under `basename` as an in-site path.
