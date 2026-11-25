# @migaia/part-plugin-dom

DOM plugin of part hosts: page-level focus, layers, style sheet writing, event adaptation and aria. It is framework-free; renderer plugins call it during commit.

## Usage

`domPlugin(options)` is a plugin factory: install it once per host, before a renderer plugin such as `reactPlugin()` from `@migaia/part-plugin-react`. The entry has three steps:

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin } from '@migaia/part-plugin-dom'
import { reactPlugin } from '@migaia/part-plugin-react'
import { remotePlugin } from '@migaia/part-plugin-remote'
import project from './partom.config.ts'

const host = await createPartHost({
  plugins: [domPlugin({ layout: { persistSizes: false } }), reactPlugin(), project.plugin(), remotePlugin(remoteOptions)]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

Options (layer z-indexes, focus, the style sheet root, saving layout widths, defaults of the observation events, motion engines) change runtime behaviour only, never what the plugin contributes to the catalog, so the CLI checking blueprints with default options reaches the same verdict as the runtime under any options. Every option and its default is listed under [Options in the guide](./USEGUIDE.en.md#options).

Renderer plugins obtain the services through `domPlugin.getFeature('focus' | 'layer' | 'stylesheet' | 'events' | 'aria' | 'layout' | 'motion')`.

## Behavior

- **Focus**: opening a part with `focus.restore` records the focused element and restores it on close; a removed element falls back to the nearest focusable element still present, never `body`. While a modal part is open the other top-level elements are `inert`. Call `focus.open` before `layer.open`, and `layer.close` before `focus.close`.
- **Layers**: modal dialogs use `showModal()`; popups above a top-layer element enter the top layer as popovers; others get a semantic z-index written to a dedicated `stacking` cascade layer, never a `style` attribute. Escape closes only the topmost layer and notifies the caller through `onDismiss`. A part with `dismiss.outside` also closes, again only when topmost, on a pointer press outside it; that click is not blocked and still reaches its target. `close` is idempotent.
- **Layouts**: `layout.attach` gives a layout part region landmark attributes, draggable separators that remember their width, collapse into a drawer on narrow screens, and F6 movement between regions; sizes go to a dedicated `layout` cascade layer.
- **Styles**: one sheet per host, rules kept per (layer, address) and updated in place.
- **Events**: `dom` and `custom` events use `addEventListener` and run the subscription's modifier chain in array order before dispatching; custom event names must start with the plugin name and a colon. Built-in modifiers cover propagation (`stop`, `prevent`, `self`, `outside`), keys and buttons, system keys, timing (`debounce`, `throttle`) and gestures (`longpress`, `swipe`, `drag`); event keys accept shorthand such as `click.once.stop`. Use `capture: true` on the subscription for a capture-phase listener. `delegate` installs one listener per template-node event on the template host, finds the row instance that contains the target and dispatches with its `…@item:<key>` address.
- **Aria**: addresses in relation attributes resolve to the target's id, and every element receives `data-part-address`. `applyStates` writes state-derived values as `aria-<name>`; `undefined` and `null` remove the attribute.
- **Template-row styles**: one rule for an address also matches every row instance of it.
- **Observation events**: four built-in event sources, `visible`, `hidden`, `resize` and `reach-end`, which blueprints subscribe to like `click`. Subscriptions with the same parameters share one `IntersectionObserver`, and all `resize` subscriptions share one `ResizeObserver`. Other plugins add event sources with `events.registerSource` and subscribe from their own code with `events.observe`.
- **Motion**: a node's `motion` facet declares animations for entering, leaving, hover, press, entering the viewport and state changes, played by the browser's Web Animations engine by default. Six presets are built in, and a GSAP engine lives in the subpath `@migaia/part-plugin-dom/motion-gsap`. When the system asks for reduced motion, animations jump to their end state.

Parts that manage their own focus and layering (`managedBy: 'component'`, for example Radix) bypass the focus and layer managers.

Page integration (dialog container, local storage, document title and focus, leave prompt and `page-leave`) and input event details: see the [guide](./USEGUIDE.en.md#page-integration).

## Request layer

The host sends no HTTP requests and reads no browser state itself; this package supplies the two pieces the request layer needs on a page:

- **Default transport `httpFetchPlugin()`**: a separate plugin (not part of `domPlugin`) that sends the requests the host assembled (every read and write generated from an `http-api` interface table) with `fetch`. Response header keys are lower-cased and the body goes back to the host as text; the host decodes it by `content-type`. A host has one transport: to use axios, ky or your own, install `defineHttpTransport(transport)` from `@migaia/part-host` instead. Without a transport a request fails with `HTTP_TRANSPORT_MISSING`; once one is installed the same host's requests go out, whatever the install order.
- **Environment service `part.environment`**: `domPlugin` provides `{ focused, online, visible, subscribe }` on a page (`document.hasFocus()`, `navigator.onLine`, `document.visibilityState`, with a change notification). The resource engines' `refetchOnFocus`, `refetchOnReconnect` and `pollInBackground` work through it; in a host without the service these options do nothing and the built-in engine reports the diagnostic `ENVIRONMENT_MISSING` (`part.host`) once.

```ts
import { createPartHost } from '@migaia/part-host'
import { domPlugin, httpFetchPlugin } from '@migaia/part-plugin-dom'

const host = await createPartHost({ plugins: [domPlugin(), httpFetchPlugin(), reactPlugin(), project.plugin()] })
```

For interface tables, interceptors and engine options see the [part-host guide, "Request layer"](../part-host/USEGUIDE.en.md).

## Global errors and windows

- `captureNativeErrors: true` hands the browser's `error` and `unhandledrejection` to the host's error exit with origin `native` (off by default; see [global error capture](./USEGUIDE.en.md#global-error-capture)).
- `part.window.open@1`, `part.window.navigate@1` and `part.window.close@1` open a window in the synchronous part of a click, then send that same window to an address fetched later (see [window effects](./USEGUIDE.en.md#window-effects)).

## Effect scheduling

`browserScheduler()`: the browser scheduler, installed with `domPlugin()` by default (option `scheduler`). A step's `schedule` uses `scheduler.postTask`, `scheduler.yield`, `requestAnimationFrame` and `requestIdleCallback`; APIs Safari lacks fall back to `MessageChannel` and `setTimeout`, reported once as `SCHEDULE_FALLBACK`. See the [guide](./USEGUIDE.en.md#effect-scheduling).

## Error codes (source `part.dom`)

`NATIVE_ERROR`, `WINDOW_BLOCKED`, `WINDOW_UNKNOWN`, `WINDOW_CLOSED`, `WINDOW_TARGET_INVALID`, `CUSTOM_EVENT_UNNAMESPACED`, `STYLESHEET_UNSUPPORTED`, `MODIFIER_UNAVAILABLE`, `MODIFIER_FAILED`, `MODIFIER_PLACEMENT_DELEGATED`, `EVENT_SOURCE_DUPLICATE`, `EVENT_SOURCE_UNDECLARED`, `EVENT_SOURCE_FAILED`, `MOTION_ENGINE_FAILED`, `MOTION_ENGINE_UNKNOWN`, `MOTION_PRESET_MISSING`, `MOTION_ENGINE_DUPLICATE`. See the [guide](./USEGUIDE.en.md#error-codes) for their meaning.


## Locale Sync & Browser Language Detection

- Page integration keeps `document.documentElement.lang` synchronized with `host.i18n.locale()` and restores the previous value on host disposal.
- Provides the `part.locale-languages` service so `defineLocales({ detect: true })` reads `navigator.languages`.
