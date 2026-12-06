# @migaia/part-plugin-react

React renderer plugin of part hosts: it renders resolved blueprints as React components and wraps existing React components (for example shadcn) as parts. `react` and `react-dom` (19.x) are peer dependencies.

## Usage

```ts
import { definePart, definePartPlugin, createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { bindReactComponent, reactPlugin } from '@migaia/part-plugin-react'

const button = definePart({ id: 'button@1' })
const app = definePartPlugin({
  name: 'app',
  parts: [button],
  implementations: [bindReactComponent(button, Button)]
})

const host = await createPartHost({ plugins: [domPlugin(), reactPlugin({ strictMode: true }), app] })
await host.ready()
await host.blueprint.load(blueprint)
host.mount(document.getElementById('root'), blueprint.id)
```

`reactPlugin(options)` is a plugin factory (plugin name `part-react`), installed after `domPlugin()`. Its options (a fallback component for failed nodes, how elements are obtained, `createRoot` options, `StrictMode`, virtual-scrolling overscan, outer Providers) change runtime behaviour only, never the catalog content; see [Options in the guide](./USEGUIDE.en.md#options) for every default. In a real project, plugins like `app` that contribute parts go into `defineProject`, and the entry installs `project.plugin()`.

## Binding

The `mapping` of `bindReactComponent(part, Component, mapping)` declares part-to-component prop renames, whether a slot goes to `children` or a named prop, which component callback carries which event (for example `{ events: { valueChange: 'onValueChange' } }`), and whether the root element comes from `ref` or a query. Bindings are registered as `implementations` in the catalog and keep their object identity.

## Rendering

- One React root per mount; a state change re-renders only the nodes that read it (using `useTracked` from `@migaia/store-react`).
- During commit the DOM plugin applies aria, styles, events, focus and layers.
- For a part declaring `aria: { expanded: { fromState: 'expanded' } }`, the renderer reads the state path tracked, and a state change updates only that attribute.
- A template host renders its template node once per entry of `rows`. Every node inside a row has a `@item:<key>` address, and `$item` bindings read the current row. Row instances install no listeners: the host element delegates the template node's events and also writes and removes its style rules.
- For component-managed parts (`managedBy: 'component'`), when the component reports an open-state change (`states.openChange`), the renderer writes it back to host state before dispatching the event.
- A layout part (with `behavior.layout`) and no binding is rendered by this package: landmark region elements, separators, collapse toggles and a skip-to-main link, with behaviour from the DOM plugin's `layout.attach`.
- Every node has an error boundary: an unbound ordinary part reports `BINDING_MISSING`, a render failure reports `RENDER_FAILED`, and only that node is affected; the `errorFallback` option shows a replacement component in its place. A node's `boundary` layer names a fallback fragment in metadata, with `resetOn` automatic resets and `part.boundary.reset@1` manual resets (see [node error boundaries](./USEGUIDE.en.md#node-error-boundaries-the-boundary-layer)).
- Props or fields a prop schema marks with `x-part-refs: true` are passed to the component as written; value references inside them are not evaluated (for example a router outlet's `loader.params`).
- When a node declares `motion`, commit attaches it to the DOM plugin's motion and plays `enter`; a node with `exit` that is being removed stays in place while its exit animation plays, and is removed only when it ends (or times out).
- A bound component calls `usePartHost()` during render to get the current host, for example a router outlet mounting another blueprint.

`when` rendering, document title and cancelable component events: see the [guide](./USEGUIDE.en.md#conditional-rendering-and-document-title).

## Request layer

The request layer (interface tables, resource engines, read modes) meets the renderer in two places; for the host side see [part-host's request layer](../part-host/README.en.md):

- With `query: { mode: 'suspense' }` on a resource binding, the node suspends to the nearest `suspense@1` boundary (provided by this plugin) until its data is ready, and the boundary shows its `fallback` slot; `errorFallback` receives `retry()`, and with `resetOnRetry: true` on the boundary a retry resets the failed entry through the resource engine (the watch's `reset()`, that entry's `query.reset@1`) and reads it again. See the [guide](./USEGUIDE.en.md#suspense-reads-and-suspense1).
- Providers that plugin bodies contribute through `reactProviders` (for example TanStack Query's `QueryClientProvider`) wrap every mount root, layered by `ProviderLayer`, inside `StrictMode` and outside the `providers` option; when such plugins change, the whole tree mounts again. See the [guide](./USEGUIDE.en.md#root-providers).

## Hooks, part state and forms

- The hooks in a node's `hooks` layer are called by this renderer inside the part component, in written order; the renderer also registers fourteen built-in `react.*@1` hooks (`reactHookDefinitions`) that stand for React 19's `useState`, `useMemo`, `useCallback`, `useActionState`, `useTransition` and the rest. Values that are not JSON (refs, functions) stay in each mount's handle table; metadata only sees their handle names.
- `reactPartState()` is the React part state backend and **must be installed in the same plugin list as `reactPlugin`**: `plugins: [domPlugin(), reactPlugin(), reactPartState(), …]`. With it, each part instance's `part` state lives in that instance's `useReducer`, which is what makes a subscription's `transition` non-blocking. Without it the host uses its default backend: `transition` subscriptions run as ordinary (blocking) chains and `TRANSITION_UNSUPPORTED` is reported once.
- A node with `form` is registered in `host.forms` while it is mounted. When the part descriptor says `behavior.semantics.element: 'form'`, the component receives a function `action` prop; hand it to `<form action>`. A submission runs the form effect and dispatches the node's `submit` event (`$event` is the form data as a plain object), and a `react.formStatus@1` inside the form reads `pending: true` meanwhile.
- `defineContextNamespace({ namespace, context })` turns a React context into a read-only state namespace; `$state: '<namespace>.<path>'` reads it in renders, subscription chains and derives.

Usage and guarantees: see the [guide](./USEGUIDE.en.md#hooks-and-part-state).

State patches (`state.patch@1`) of `part.*` reach the React backend as the reserved action `patch`, sharing `applyStatePatch` with the default backend, and do not block input inside a `transition`. See the [guide](./USEGUIDE.en.md#state-patches).

## Page agents

When a page node declares `agent: { events, describe }`, the generated page (production builds too) calls `useAgentTarget` while the node is mounted. It registers the node address, its row inside a list, the part, the description and the handler of each declared event in the shared agent registry, and removes the entry on unmount. An agent action runs the same handler a user press would run. The host reads page snapshots and runs actions with `PageAgent` from `@migaia/part-runtime`, and must supply the authorize and audit functions.

## Error codes (source `part.react`)

`BINDING_MISSING`, `PART_ELEMENT_MISSING`, `PROVIDER_FORBIDDEN`, `RENDER_FAILED`, `BOUNDARY_RESET_LOOP`, `BOUNDARY_FALLBACK_FAILED`.


## Internationalization Hooks

- `useMessage(name, args?)` and `useMessages()` read tracked translations inside React part components and re-render only when the active locale or catalog changes.
- Layout region labels resolve in order: blueprint `labels` override → `meta['part.i18n'].regions` translation → literal `label`.
