# `@migaia/part-plugin-react` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is for. `react` and `react-dom` 19.x are peer dependencies; install the package together with `@migaia/part-plugin-dom`.

## Find by scenario

| Problem                                                         | API / how                                     | Section                                              |
| --------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------- |
| Turn an existing shadcn component into a part                   | `bindReactComponent`                          | [Wrap an existing component](#wrap-an-existing-component) |
| The component's callback name differs from the event name       | `mapping.events`                              | [Events and callbacks](#events-and-callbacks)        |
| A Radix dialog manages its own focus, but the host must know whether it is open | `managedBy: 'component'`, `states.openChange` | [Component-managed open state](#component-managed-open-state) |
| Change one state without re-rendering the page                  | `useTracked` (internal)                       | [Re-render only nodes that read the state](#re-render-only-nodes-that-read-the-state) |
| Render a list driven by state                                   | `template`, `$item`                            | [List rows](#list-rows)                              |
| `aria-expanded` follows state                                   | `aria.fromState`                              | [State-derived aria](#state-derived-aria)            |
| One failing component must not take the page down               | per-node error boundary                       | [Failure isolation](#failure-isolation)              |
| Wrap every mount in a theme or component-library Provider | `providers` | [Options](#options) |
| Options are not enough to extend rendering | options → Feature/hook → new plugin | [Enhancement order](#enhancement-order) |
| A part component reads or writes state, or mounts another blueprint | `usePartHost` | [Getting the host in a component](#getting-the-host-in-a-component) |
| A node finishes its fade-out before it is removed | `motion.exit` | [Exit animations](#exit-animations) |
| Show one loading placeholder for a whole block until its data is there; components only get ready data | `mode: 'suspense'`, `suspense@1` | [Suspense reads and `suspense@1`](#suspense-reads-and-suspense1) |
| Let the user press "Retry" to read again after a failure | `retry` of `errorFallback`, `resetOnRetry` | [Suspense reads and `suspense@1`](#suspense-reads-and-suspense1) |
| An engine plugin's Provider (such as TanStack Query's) must wrap every mount | plugin body `reactProviders` | [Root providers](#root-providers) |
| Use React hooks such as `useState` or `useTransition` while staying in metadata | `hooks` layer, `react.*@1` | [Hooks and part state](#hooks-and-part-state) |
| Keep showing the old content after a click until the new content is ready | `reactPartState()`, subscription `transition` | [Hooks and part state](#hooks-and-part-state) |
| Show "Submitting" on a button while a form submits | `<form action>`, `react.formStatus@1` | [Form action](#form-action) |
| Read a theme or user from a React context in a page | `defineContextNamespace` | [Context namespaces](#context-namespaces) |

## Install

`reactPlugin(options)` is a plugin factory (plugin name `part-react`), installed after `domPlugin()`. Plugins contributing parts go into the project, and the entry has three steps:

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin({ providers: [ThemeProvider] }), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

Options can be given at host level `createPartHost({ config: { 'part-react': {...} } })`, as factory parameters `reactPlugin({...})`, or changed at runtime with `host.configure('part-react', {...})`, each overriding the one before. Plain objects merge key by key; arrays (such as `providers`), functions and components replace as a whole.

## Options

| Option | Default | Effect |
|---|---|---|
| `errorFallback` | `null` | Component shown in place of a node that failed to render, receiving `{ address, error, retry }`; calling `retry()` renders the node again. `null` shows nothing. Reporting is unchanged (`RENDER_FAILED`) |
| `element` | `'ref'` | How a binding without `mapping.element` gets its root element: `ref` needs the component to forward `ref` to its root; `query` wraps the component in a `display: contents` container |
| `root.identifierPrefix` | unset | Passed to each mount's `createRoot`, so `useId` does not collide when a page has several React roots |
| `root.onRecoverableError` | unset | Passed to each mount's `createRoot`; receives errors React recovered from |
| `strictMode` | `false` | Wrap each mount in `<StrictMode>`, to find side-effect problems during development |
| `virtual.overscan` | `3` | Extra rows rendered before and after the visible range when a virtual template sets no `overscan` |
| `providers` | `[]` | Application providers wrapping each mount from the outside in (theme, component library context, i18n and so on); the first item is outermost. Providers that plugins contribute through `reactProviders` wrap outside them, see [Root providers](#root-providers) |

The defaults are exported as `REACT_DEFAULTS`, the element modes as `ElementMode`, and the fallback's props type is `IErrorFallbackProps`.

```tsx
import { reactPlugin, type IErrorFallbackProps } from '@migaia/part-plugin-react'

function NodeError(props: IErrorFallbackProps) {
  return <div role="alert">This section cannot be shown right now ({props.address})</div>
}

reactPlugin({ errorFallback: NodeError, providers: [ThemeProvider, TooltipProvider] })
```

Options change runtime behaviour only, never the catalog content. Changing them at runtime goes through `host.configure('part-react', patch)`: the host rebuilds the renderer plugin with the new options, replaces it and then rebuilds every mount (mount handles stay the same). Component state is lost, so do not use it for frequent switching. When the dom plugin is replaced through `configure`, this plugin, which depends on it, restarts too.

## Enhancement order

When rendering behaviour needs to change, take the first of these that is enough:

1. **Options.** The fallback component, the element mode, Providers, `StrictMode`, `createRoot` options and overscan only need an option change.
2. **Features and hooks.** A part component that needs the host uses `usePartHost()` (next section); one that needs element size, visibility or motion uses the dom plugin's Features (`events.observe`, `motion`), described in the `@migaia/part-plugin-dom` guide.
3. **A new plugin.** Adding parts means writing a plugin that contributes the parts and their `bindReactComponent` bindings.

Parts that need outer context use the `providers` option, parts that need the host use `usePartHost()`; neither points to a stale object after a plugin is replaced.

## Wrap an existing component

```tsx
import { definePart, definePartPlugin, createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { bindReactComponent, reactPlugin } from '@migaia/part-plugin-react'
import { Button } from '@/components/ui/button'

const button = definePart({ id: 'button@1', props: buttonProps })
const app = definePartPlugin({
  name: 'app',
  parts: [button],
  implementations: [bindReactComponent(button, Button)]
})

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin(), app] })
await host.ready()
await host.blueprint.load(blueprint)
host.mount(document.getElementById('root'), blueprint.id)
```

Each `mount` uses its own React root. The root element comes from `ref` by default, and components wrapped in `memo`, `forwardRef` or `lazy` bind directly. For a component that does not forward `ref`, use `mapping.element: 'query'`: the renderer wraps it in a `display: contents` container that carries the DOM behaviour. With the default `ref`, a component whose ref received no element by the first layout effect after mounting is reported once through the host diagnostics as `PART_ELEMENT_MISSING` (with address and part id), and gets no element-dependent behaviour such as modifiers in that mount. `partom extract` drafts such bindings from shadcn sources.

## Events and callbacks

```ts
bindReactComponent(combobox, Combobox, {
  props: { value: 'selected' },
  events: { valueChange: 'onValueChange' },
  slots: { empty: 'emptyState' }
})
```

`props` renames part props to component props; `events` connects component callbacks to the part's `component` events, with the callback argument as the event `detail`; `slots` puts a slot into `children` or a named prop.

## Component-managed open state

Components such as Radix handle focus, Escape and layering themselves. With `managedBy: 'component'` the host does not call the DOM plugin's focus and layer management. The host still owns the open state: it binds the prop named by `states.openState` to a state path, and when the component calls the callback declared as `states.openChange`, the renderer writes the new value to that path before dispatching the event.

```ts
definePart({
  id: 'dialog@1',
  behavior: { managedBy: 'component', states: { names: ['open'], openState: 'open', openChange: 'openChange' } },
  events: { openChange: { kind: 'component' } }
})
```

## Re-render only nodes that read the state

Each node subscribes only to its own address, and bound values are read tracked on the host's reactive runtime. Writing a state path re-renders only the nodes that read it; after a host `patch`, only changed addresses are notified.

## List rows

```json
{
  "tag": "list@1",
  "id": "rows",
  "template": {
    "itemKey": "id",
    "items": { "$state": "page.rows" },
    "node": {
      "tag": "item@1",
      "id": "item",
      "facets": { "props": { "label": { "$item": "name" } }, "events": { "click": { "handler": "open-row@1" } } }
    }
  }
}
```

A template host renders its template node once per entry of `rows`, after its own children. The row key is the string value of the row's `itemKey` field and is also the React key. Every node inside a row has a `@item:<key>` address, and `$item` bindings read the current row. Row instances install no listeners: the host element installs one delegated listener per template-node event, finds the row from the event target and dispatches with the row-instance address, so the effect reads `event.itemKey`. The host element also writes and removes the template node's style rules, which all rows share.

Limit: if the template node declares an open state, all rows share one state path.

## Render only visible rows of large lists

When a template declares `virtual: { itemHeight, overscan }` (without `overscan` it takes the `virtual.overscan` option, 3 by default), the renderer creates nodes only for rows in the visible range plus `overscan` rows on each side, so row addresses `…@item:<key>` exist only for those rows. Two spacer elements fill the height of skipped rows (`<tr>` inside a `tbody`, `<li>` inside `ul`/`ol`, `<div>` otherwise, all with `aria-hidden="true"` and `data-part-spacer`). The scroll container is the host's nearest `overflow-y: auto|scroll` ancestor, or the document; the range is recomputed on scroll and container resize and does not re-render when unchanged. Rows must have a fixed height; templates without `virtual` still render every row.

## Data resources and form fields

When a part declares `behavior.resource` and the blueprint puts `{ $resource }` on that prop, the component subscribes to the resource after commit and releases it on unmount; the snapshot (`status`, `data`, `error`, `refreshing`, `page`) is passed as that prop. When the current status maps to a slot in `behavior.resource.slots` and the blueprint fills it, the slot content shows instead of the component; status slots are never passed to the component as children. The first frame, before the subscription exists, shows `loading`. The node root carries `data-resource-status` (the status) and `aria-busy="true"` (loading or refreshing); the component must forward `ref` for them to be written. A template host bound to a resource without `rows` takes its rows from the snapshot's `data` (or `data.items`), rendered only when `ready`; after a parameter change the old rows stay until the new data arrives.

When a part declares `behavior.field` and its value prop is bound to `$state`, the field's change event writes the new value to that path before the blueprint's subscription runs. Component callback events go through the mapped callback; DOM events (such as `input`) are listened for on the root element. Fields inside template rows are not written back.

## Request layer

Reads, caching and requests of the request layer live in the host and the resource engine (see the [request layer section of the part-host guide](../part-host/USEGUIDE.en.md)). The renderer meets it in two places: root providers that resource engines and other plugins contribute through `reactProviders` (next section), and suspense reads with `query: { mode: 'suspense' }` and the `suspense@1` boundary (the section after).

## Root providers

Engine and application plugins can write `reactProviders: [{ id, order, component }]` in their plugin body to ask the renderer to wrap every mount root in a Provider. The TanStack Query adapter uses it to mount `QueryClientProvider`, so `useQuery` in a hand-written part shares the client with the metadata resources. `order` takes `ProviderLayer` from `@migaia/part-contract` (`client`, `context`, `engine`, `devtools`): inside one layer providers keep registration order, `client` is outermost and `devtools` innermost. The type is `IReactProviderDefinition`.

Every mount, from the outside in:

1. `StrictMode` (when the `strictMode` option is true);
2. the plugins' `reactProviders`, layered as above;
3. the `providers` option, first item outermost;
4. the tree rendered from the blueprint.

Application providers sit inside the plugin providers, so they can use the engine's client themselves.

Providers from `remote:` plugins are not mounted: the renderer reports `PROVIDER_FORBIDDEN` once per such provider through `onError` (reported, not thrown), and the other providers still apply. A provider is code that can reach tokens, clients and similar objects, so only plugins the application assembles may contribute one.

**Re-mount cost.** When a plugin with `reactProviders` is installed, replaced or removed, the renderer wraps every mount root again. The number of wrapping layers changes, so the element types under the root change too, and React unmounts and mounts the whole tree again: component state (unsubmitted input, open state, scroll position and so on) is lost, and resource reads subscribe again under each engine's cache rules. Install engine plugins at startup, not in the middle of user work. Changing only the `providers` option goes through `host.configure`, which rebuilds the mounts as well (see [Options](#options)).

## Suspense reads and `suspense@1`

With `query: { mode: 'suspense' }` on a resource binding, the node does not render its component before the data is ready; it suspends to the nearest `suspense@1` boundary, which shows its `fallback` slot. When the data arrives the component receives the `ready` snapshot directly, never a `loading` one, and the node's `loading` slot is not shown. When a read fails and there is no previous data, the error goes to the node's error boundary (`RENDER_FAILED`, original on `cause`), which shows `errorFallback`. This plugin provides `suspense@1`; nothing else needs registering.

```json
{
  "tag": "suspense@1",
  "id": "orders",
  "facets": {
    "props": { "resetOnRetry": true },
    "slots": { "fallback": [{ "tag": "spinner@1", "id": "wait" }] }
  },
  "children": [
    {
      "tag": "table@1",
      "id": "list",
      "facets": { "props": { "source": { "$resource": "shop.orders@1", "query": { "mode": "suspense" } } } }
    }
  ]
}
```

The `retry()` that `errorFallback` receives clears the node's failure and renders it again:

- With `resetOnRetry: true` on the boundary (the counterpart of TanStack Query's `QueryErrorResetBoundary`), the failed read runs again: the boundary shows `fallback` first, then the data once the read ends; if it fails again, `errorFallback` shows again and `RENDER_FAILED` is reported once more.
- Without `resetOnRetry`, `retry()` only renders again; the cached error is still there, so the node fails again at once and no request is sent. This matches TanStack Query without a `QueryErrorResetBoundary`.

```tsx
function NodeError(props: IErrorFallbackProps) {
  return (
    <div role="alert">
      Failed to load <button onClick={props.retry}>Retry</button>
    </div>
  )
}
```

On retry the renderer calls `reset()` on the node's resource watch: the host resets that one entry through the active engine (the same as the platform effect `query.reset@1`, limited to the binding's entry), which drops the cached error and reads again, so the built-in, TanStack and ahooks engines each apply their own reset rules; renders repeated while suspended (for example under `StrictMode`) send one request only. A suspense read starts before the first commit, and the commit keeps that read instead of reading twice.

## State-derived aria

For a part declaring `aria: { expanded: { fromState: 'expanded' } }`, the renderer reads the state path tracked. A state change re-renders only that node, and the commit rewrites its `aria-expanded`.

## Layouts

With `layoutsPlugin()` from `@migaia/part-layouts` in the project, a blueprint root can name a layout such as `nav-content@1`. A layout part without a React binding is rendered by this package:

- The layout root is a `div`; each region renders as `header`, `nav`, `main`, `aside`, `footer` or `section` by its landmark and holds that region's slot content.
- A resizable region gets a separator next to it; a collapsible region gets a toggle button labelled with the region label (hidden until the region collapses).
- The outermost layout's first child is a skip-to-main link with the blueprint's `props.skipLabel` as text, `Skip to main content` by default; activating it moves focus to `main`.
- A layout inside another layout's region is an inner layout: its `main` region renders as a `div` and it renders no skip link, so the page keeps one `main` landmark.

Dragging, collapsing, F6 and the rest come from the DOM plugin. A layout part bound to your own component renders as an ordinary part, and that component is responsible for layout behaviour.

## Getting the host in a component

A bound component calls `usePartHost()` during render to get the host its mount belongs to. The host object is the same before and after plugin replacements, so it can go into effect dependencies:

```tsx
import { usePartHost } from '@migaia/part-plugin-react'
import { useLayoutEffect, useRef } from 'react'

function Embed(props: { readonly blueprint: string }) {
  const host = usePartHost()
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const handle = host.mount(container.current, props.blueprint)
    return () => handle.unmount()
  }, [host, props.blueprint])
  return <div ref={container} />
}
```

The router plugin's outlet mounts page blueprints this way. Read and write state with `host.state`; for tracked reads combine it with `useTracked` from `@migaia/store-react`.

## Exit animations

When a node's `motion` declares `exit`, removing it from a list or slot does not make it vanish at once: the renderer keeps it at its previous position, calls the dom plugin's `motion.play(address, element, 'exit')`, and unmounts it when the animation ends.

- The longest wait is the dom plugin's `motion.exitTimeoutMs` option (1000 milliseconds by default); the node is unmounted after it even if the animation has not ended.
- A leaving node that comes back into the list (same key) becomes a normal node again and is not mounted twice.
- Merging the old and new child lists walks them once, so the cost follows the number of children.
- `enter` plays on the node's first commit; `hover`, `press`, `visible` and `state` are triggered by listeners the dom plugin attaches at commit.

## Failure isolation

Every node sits inside an error boundary. An unbound part reports `BINDING_MISSING`, and a render failure reports `RENDER_FAILED` with the original on `cause`. Each failure is reported once through the host's `onError` and affects only that node and its subtree. The failed spot shows nothing by default; with the `errorFallback` option it shows that component, which can call `retry()` to render the node again (retrying a suspense read: see [Suspense reads and `suspense@1`](#suspense-reads-and-suspense1)).

## Node error boundaries (the `boundary` layer)

To decide in metadata what a failure shows, give the node a `boundary` layer: when its subtree fails to render, the fallback fragment shows and the error is reported once with origin `boundary` (a node without `boundary` still reports with `render` and uses `errorFallback`, as in the previous section).

```json
{ "tag": "card@1", "id": "orders",
  "boundary": {
    "fallback": { "fragment": "error-card@1", "props": { "title": "Orders failed to load" } },
    "resetOn": [{ "$route": "path" }] },
  "children": [ ... ] }
```

- Inside the fallback fragment `$error` reads a summary of the error the boundary caught (`message`, `code`, `source`; no `stack`), and `$prop.boundary` is the boundary node's address; `error` and `boundary` are reserved parameter names, other `props` are passed as usual.
- The platform effect `part.boundary.reset@1 { address? }` resets the nearest boundary (or the one at `address`) and remounts its subtree; put it on the fallback's "retry" button.
- `resetOn` lists value references; when any of them changes the boundary resets once by itself. Three more failures within 10 seconds of an automatic reset report `BOUNDARY_RESET_LOOP` once and stop automatic resets; a manual reset clears the count.
- When the fallback fragment itself fails, `errorFallback` shows instead and `BOUNDARY_FALLBACK_FAILED` is reported once (the fragment's own failure on `cause`).
- Boundaries cover render failures only; a failing click effect goes to the subscription's `catch`, and when unhandled it is reported with origin `effect`.

## Conditional rendering and document title

For nodes with `when` the renderer creates or unmounts the subtree as the condition (tracked through `host.state.resolve`) changes. Every mount is recorded with the dom document integration; the blueprint mounted last sets `document.title`.

## User-collapsible regions

A layout's `collapsible: true` regions render a collapse button (`data-part-collapse=<region>`, with `aria-expanded` and `aria-controls`). A click emits the component event `layout-collapse` (constant `LAYOUT_COLLAPSE_EVENT` from `@migaia/part-contract`) with `{ region, collapsed }`; the layout is controlled, so the blueprint writes it back into the node's `collapsed` prop (for example bound to an in-memory namespace `{ $state: 'ui.collapsed' }` and written at `['ui', 'collapsed', { $event: 'region' }]`). A collapsed region takes no width and is not focusable (`inert`); after an expand the button asked for, focus moves into the region.

## Cancelable component events

For events declared `kind: 'component'`, `cancelable: true`, the callback returns `false` synchronously when the subscription carries `prevent@1` (cancelled) and `true` otherwise; dispatch still runs asynchronously. Components call `preventDefault()` on the original event accordingly.

## Hooks and part state

A node's `hooks` layer lists hooks in order; the renderer calls each one inside the part component. Read results with `$hook`, subscribe to events with `hook:<as>.<event>`, and call actions with `part.hook.call@1`:

```json
{
  "tag": "button@1",
  "id": "save",
  "hooks": [
    { "as": "tr", "use": "react.transition@1" },
    { "as": "open", "use": "react.state@1", "args": { "initial": false } }
  ],
  "state": { "reducer": "app.counter@1", "initial": { "count": 0 } },
  "facets": {
    "props": { "busy": { "$hook": "tr", "path": "pending" } },
    "events": {
      "click": {
        "transition": "tr",
        "handler": "api.save@1",
        "then": [{ "handler": "part.dispatch@1", "args": { "type": "add", "payload": 1 } }]
      }
    }
  }
}
```

Install:

```ts
const host = await createPartHost({
  plugins: [domPlugin(), reactPlugin(), reactPartState(), app]
})
```

`reactPartState()` must be installed together with `reactPlugin`. Without it the host's default store holds `part` state: `state`, `defineReducer` and `part.dispatch@1` still work, but a subscription's `transition` falls back to an ordinary chain (blocking updates) and the host reports `TRANSITION_UNSUPPORTED` once.

How the React backend behaves:

- One record per part instance; the state lives in that instance's `useReducer`. Renders read the state React is rendering, so transitions, `useDeferredValue` and Suspense work as they do in React.
- A subscription with `transition: '<as>'` runs its whole chain as one async action of that `react.transition@1`; `pending` stays `true` from the start of the chain to its end. Only that chain's own writes go into the transition: when another chain without `transition` writes the same instance at the same time, its write shows at once and is not pulled into the running transition.
- Reads outside a render (subscription chains, derives, `host.state.read`, `host.partState.snapshot`, the devtools and studio snapshots) see the committed state with every not yet committed action applied in dispatch order. When React commits an urgent update first and skips a transition update that is still waiting, these reads still include the skipped step; the render shows it once the transition commits.
- When an instance unmounts its record goes; committed values stay in the host state.

Reading and writing the built-in hooks: `$hook` of `react.state@1` is its current value; write it with `{ "handler": "part.hook.call@1", "args": { "as": "open", "action": "set", "args": { "value": true } } }` (a functional update writes `{ "updater": "<derive id>" }`; not both). `react.ref@1` and `react.callback@1` give `{ handle }`; a part props field whose schema says `format: 'handle'` receives the ref or function. A hook's handles go when it unmounts; using the old handle name afterwards reports `HANDLE_UNKNOWN` (part.host).

### State patches

When `state.patch@1` writes `part.*`, the host hands the evaluated operations to the React backend as the reserved action `patch`; the backend and the host's default backend use the same pure function `applyStatePatch`, and custom reducers never see `patch`. In a `transition` subscription the patch commits inside the transition like `assign`, so an input still updates at once; waits of a step's `schedule` count inside the transition and `pending` stays `true`. The React backend applies a patch synchronously in its reducer and never yields; large patches stay responsive through the transition.

## Form action

A node with `form` is registered in `host.forms` while it is mounted, so `part.form.submit@1 { state }` in a chain finds it. When the part descriptor says `behavior: { semantics: { element: 'form' } }`, the component receives a function `action` prop:

```tsx
function Form(props: { action?: (data: FormData) => Promise<void>; children?: ReactNode }) {
  return <form action={props.action}>{props.children}</form>
}
```

On submit React calls the function inside a transition, and the renderer:

1. runs the form's `form.effect` (the same path as `part.form.submit@1` in a chain: `<state>.run`, `saved` and `issues` are written as usual);
2. dispatches the node's `submit` event; `$event` is the form data as a plain object (repeated names become arrays, files `{ name, size, type }`).

The submission ends when both have ended; meanwhile a `react.formStatus@1` inside the form reads `{ pending: true, data, method }` (`action` reads `null` when it is a function). To hand the submission to `react.actionState@1`, write in the `submit` subscription:

```json
{ "handler": "part.hook.call@1", "args": { "as": "save", "action": "dispatch", "args": { "payload": { "$event": "" } } } }
```

A form part receives `submit` from the form action only. Do not also map `submit` through `mapping.events` in its binding: the event would be dispatched twice. The rule `react.form-submit-mapping` (error) reports a node whose part has `behavior.semantics.element: 'form'` and whose binding maps `submit`.

## Context namespaces

```ts
defineContextNamespace({ namespace: 'theme', context: ThemeContext })
```

Put `ThemeContext`'s Provider in `reactPlugin({ providers })`. `$state: 'theme.color'` reads the same value in renders, chains and derives:

- The first render of the first mount already reads the Provider's value (never `undefined` first).
- When a host has several mounts, the value belongs to the earliest mount that is still mounted; the others' values are kept but not shown. When the owning mount goes, the next earliest mount takes over.
- The namespace is read-only; writes neither fail nor change it.

## Error codes

Source `part.react`: `BINDING_MISSING` (an ordinary part has no React binding), `PART_ELEMENT_MISSING` (with the default `ref` mode the component never passed an element to `ref`), `PROVIDER_FORBIDDEN` (a `remote:` plugin contributed `reactProviders`; that provider is left out), `RENDER_FAILED` (the component threw while rendering, including a failed suspense read), `BOUNDARY_RESET_LOOP` (a boundary kept failing after automatic resets; automatic resets stop), `BOUNDARY_FALLBACK_FAILED` (the fallback fragment itself failed).

## Build and verify

Tests run in a real Chromium (vitest browser mode).

```bash
pnpm --filter @migaia/part-plugin-react run fmt
pnpm --filter @migaia/part-plugin-react run lint
pnpm --filter @migaia/part-plugin-react run typecheck
pnpm --filter @migaia/part-plugin-react run test
```


## Using `useMessage` in Part Components

Call `useMessage('ns:key', args)` or `const t = useMessages()` inside React part implementations to read reactive translations bound to the current host.
