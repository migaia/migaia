# `@migaia/part-plugin-dom` guide

[中文](./USEGUIDE.md)

See the [README](./README.en.md) for what the package is for. Applications rarely call this package directly: renderer plugins call it during commit. The sections below show what to write in blueprints and part definitions, and how a renderer plugin calls it.

## Find by scenario

| Problem                                                      | How                              | Section                                    |
| ------------------------------------------------------------ | -------------------------------- | ------------------------------------------ |
| Focus returns to the trigger after a dialog closes           | `focus.restore`                  | [Focus restore](#focus-restore)            |
| A dropdown inside a modal still shows on top                 | `behavior.layer`                 | [Layers](#layers)                          |
| Close a dropdown on a click outside it                       | `dismiss.outside`                | [Close on outside click](#close-on-outside-click) |
| Outside clicks, key filters, debounce, long press, swipe, drag | subscription modifiers, `click.once.stop` keys | [Modifiers and shorthand event keys](#modifiers-and-shorthand-event-keys) |
| Receive an event in the capture phase                        | subscription option `capture: true` | [Capture phase](#capture-phase)         |
| A thousand-row list without a thousand listeners             | `events.delegate`                | [List event delegation](#list-event-delegation) |
| Change a theme colour in one place                           | `styleHooks`, `stylesheet`       | [Styles](#styles)                          |
| Resizable sidebar, narrow-screen collapse, F6 between regions | `layout.attach` | [Layouts](#layouts) |
| Change layer z-indexes, the focus restore strategy, stop saving layout widths | `domPlugin(options)` | [Options](#options) |
| Options are not enough and a new capability is needed | options → Feature extension points → new plugin | [Enhancement order](#enhancement-order) |
| Record impressions when elements enter the viewport, load more at the end of a list | `visible`, `hidden`, `resize`, `reach-end` | [Observation events](#observation-events) |
| Follow an element's size from plugin code | `events.observe` | [Subscribing to and registering event sources from plugin code](#subscribing-to-and-registering-event-sources-from-plugin-code) |
| Cards fade in, list rows appear one after another, fade out on leave | `motion` facet, presets | [Motion](#motion) |
| Animate with GSAP | `@migaia/part-plugin-dom/motion-gsap` | [GSAP engine](#gsap-engine) |
| The catalog lacks a browser capability you need | write a local plugin, contribute a descriptor | [Integrating native browser capabilities](#integrating-native-browser-capabilities) |
| Send interface-table requests with `fetch`, or switch to axios | `httpFetchPlugin()`, `defineHttpTransport` | [Request layer](#request-layer) |
| Read again when the window regains focus or the network returns | `part.environment`, `refetchOnFocus` | [Request layer](#request-layer) |

## Install

`domPlugin(options)` is a plugin factory (plugin name `part-dom`). Install it once per host, before the renderer plugin:

```ts
const host = await createPartHost({
  plugins: [domPlugin({ focus: { restore: 'none' } }), reactPlugin(), project.plugin()]
})
await host.ready()
host.mount(document.getElementById('app'), 'site')
```

Calling `domPlugin(...)` only records the parameters; the host merges, validates and builds the plugin at install. Options can be given in three places, each overriding the one before: host level `createPartHost({ config: { 'part-dom': {...} } })`, factory parameters `domPlugin({...})`, and at runtime `host.configure('part-dom', {...})`. Plain objects merge key by key; arrays, functions and DOM objects replace as a whole. When the merged options are invalid, the host rejects the install with `PLUGIN_OPTIONS_INVALID`, the issue list on `cause`.

Installing the plugin touches no DOM global; it starts working on the page only when a renderer plugin calls its Features.

## Options

| Option | Default | Effect |
|---|---|---|
| `layers` | `{ base: 0, sticky: 100, dropdown: 1000, overlay: 1100, modal: 1200, toast: 1300 }` | z-index per semantic layer. When another library on the page uses a range of z-indexes, raise the whole table |
| `focus.focusable` | `'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])'` | Selector of keyboard-focusable elements, used by focus traps and the initial focus on open |
| `focus.restore` | `'previous'` | `previous` gives focus back on close as the part's `focus.restore` asks; `none` never does |
| `styles.root` | `null` | Where the host style sheet is adopted (`adoptedStyleSheets`): `null` is the current document; a `ShadowRoot` keeps the styles inside that shadow tree |
| `layout.persistSizes` | `true` | Save region widths after the user drags them |
| `layout.storage` | `null` | Where widths are saved, needing `getItem` and `setItem`; `null` is the page's `localStorage` |
| `layout.storagePrefix` | `'part-layout:'` | Key prefix of saved widths |
| `observe.visible.threshold` | `0` | Default intersection ratio of the `visible` and `hidden` event sources |
| `observe.visible.rootMargin` | `'0px'` | Default margin of the `visible` and `hidden` event sources |
| `observe.reachEnd.rootMargin` | `'0px'` | Default margin of the `reach-end` event source; `'200px'` fires 200 pixels before the end |
| `motion.engines` | `{}` | Extra motion engines by name, as loaders called on first use |
| `motion.engine` | `'waapi'` | Engine used at start; `waapi` is the built-in Web Animations engine |
| `motion.reducedMotion` | `'respect'` | `respect` jumps to the end state when the system asks for reduced motion; `ignore` plays as usual |
| `motion.exitTimeoutMs` | `1000` | Longest wait for an exit animation; after it the renderer removes the node anyway |

The defaults are exported as `DOM_DEFAULTS` (its `layers` is `LAYER_Z_INDEX`, its `motion` is `MOTION_DEFAULTS`).

These options change runtime behaviour only: whatever they are, the plugin registers the same built-in modifiers, four event source descriptors and six motion presets in the catalog, so `partom doctor` checking blueprints with default options agrees with the runtime.

Changing options at runtime goes through `host.configure('part-dom', patch)`: the host rebuilds the plugin with the merged options and replaces the old generation. Plugins depending on it, such as `part-react`, restart, and the host rebuilds every mount (mount handles stay the same). Component state on the page is lost and open layers close, so it is a rare operation; do not use it for frequent changes such as theme switching.

## Enhancement order

When behaviour needs to change or grow, take the first of these that is enough:

1. **Options.** Swapping a value, a strategy or a replaceable function (the z-index table, focus restore, where widths are saved, default observation thresholds, the motion engine) only needs an option change, no code.
2. **Feature extension points.** Registering an implementation into the plugin at runtime: `events.registerSource` adds an event source, `events.observe` subscribes to an event source from your own plugin code, `motion.registerEngine` adds a motion engine. These calls live in your own plugin and register with the credential (`owner`) the host hands the plugin in `onInstall`.
3. **A new plugin.** Adding new parts to the catalog (for example a chart or a canvas part), or bringing a third-party library installed on demand, means writing a plugin that contributes the parts and their implementations.

Blueprints and remote modules refer to these capabilities only by id (event name, preset id, part id); native code lives only in reviewed local plugins. The full procedure is under [Integrating native browser capabilities](#integrating-native-browser-capabilities).

## Focus restore

A part with `focus: { restore: true }` records the focused element when it opens and restores it on close. When that element was removed, focus falls back to the nearest focusable element that still exists, never `body`. While a modal part is open, the page's other top-level elements are `inert`.

Renderer plugins call `focus.open` before `layer.open` when opening, and `layer.close` before `focus.close` when closing.

## Layers

- `layer: 'top'` on a `<dialog>`: `showModal()`.
- A popup opened while a top-layer element is open: a popover in the top layer, so a dropdown inside a modal is never covered.
- Otherwise: a z-index from the semantic level (`dropdown`, `overlay`, `modal`, `toast` and so on), written to a dedicated `stacking` cascade layer, never a `style` attribute.

Escape closes only the topmost layer and notifies the caller through `onDismiss`. Blueprints cannot set `z-index` (rule `behavior.no-zindex`).

## Close on outside click

```ts
definePart({
  id: 'menu@1',
  behavior: { layer: 'dropdown', dismiss: { outside: true }, states: { names: ['open'], openState: 'open' } }
})
```

A pointer press (`pointerdown`, capture phase) outside the topmost part closes only that part, like Escape. The click is not blocked and still reaches its target. A click on a modal dialog's `::backdrop` targets the dialog itself, so for modals the dialog's box decides whether the press was outside. Parts that manage their own layering (`managedBy: 'component'`, such as Radix) do not pass through here; the component handles it.

## Modifiers and shorthand event keys

A subscription can carry a modifier chain. Modifiers run in array order and each can stop the event; the effect is dispatched only after all of them pass. A modifier is written `name@major`, or as an object when it takes arguments:

```json
{ "events": { "click": { "handler": "save@1", "modifiers": ["stop@1", { "id": "debounce@1", "args": { "ms": 200 } }] } } }
```

An event key may also use dot shorthand: the first segment is the event name, `once`, `capture`, `passive` and `native` are listener options, and every other segment is a modifier (`@1` when the major is omitted). These two are equivalent:

```json
{ "events": { "click.once.stop.outside": { "handler": "close@1" } } }
{ "events": { "click": { "handler": "close@1", "once": true, "modifiers": ["stop@1", "outside@1"] } } }
```

`native` applies to component events: instead of the component callback, it listens for the native event of the same name on the part's root element (for example `click.native`).

Built-in modifiers registered by this plugin:

| Modifier | Effect |
|---|---|
| `stop`, `prevent`, `self` | Stop propagation; cancel the default action; continue only when the target is the part element itself |
| `outside` | Listens on the document in the capture phase and continues only for clicks outside the part, so an outer `stopPropagation` cannot hide them; DOM events only, not on template rows |
| `enter`, `esc`, `tab`, `space`, `up`, `down`, `delete` | Continue only for that key (`delete` accepts Delete and Backspace) |
| `left`, `right`, `middle` | Arrow key for keyboard events, mouse button for mouse events |
| `key` | `{ keys: [...] }`, filters by `KeyboardEvent.key` |
| `ctrl`, `shift`, `alt`, `meta`, `exact` | Require that system key; `exact` requires exactly the system keys written in the subscription |
| `debounce`, `throttle` | `{ ms }`, default 300; debounce passes only the last event, throttle the first of each window |
| `longpress` | On `pointerdown`; `{ ms, tolerance }`, dispatches `{ x, y, duration }` after a still hold |
| `swipe` | On `pointerdown`; `{ distance, direction }`, dispatches `{ direction, dx, dy }` at release |
| `drag` | On `pointerdown`; `{ threshold }`, captures the pointer and dispatches `{ phase: 'start' \| 'move' \| 'end', x, y, dx, dy }` |

Double click, touch, scroll and drag-and-drop are native events (`dblclick`, `touchstart`, `scroll`, `dragstart`, ...): subscribe to them directly and add modifiers as needed, for example `scroll.passive.throttle`.

Custom modifiers are defined with part-host's `defineModifier` and registered through `definePartPlugin({ modifiers })`. When a modifier is missing at runtime the subscription installs no listener and `MODIFIER_UNAVAILABLE` is reported through diagnostics; a throwing modifier reports `MODIFIER_FAILED` with the original error on `cause`. These errors carry `address`, `event` and `modifier`.

## Capture phase

```json
{ "events": { "click": { "handler": "track@1", "capture": true } } }
```

`capture`, `once` and `passive` become native listener options. `component` events have no capture phase; rule `event.component-no-capture` reports that.

## List event delegation

For a template host, the renderer plugin calls `delegate` once per template-node event on the host element; row instances install no listeners:

```ts
dom.events.delegate('orders/rows/item', listElement, 'click', subscription, declaration)
```

For each event, the listener walks up from the target through elements with `data-part-address` until it finds a row instance of that template node (`orders/rows/item@item:<key>`), then dispatches with that address. Events outside every row are ignored. The `self` modifier compares against the row instance element; `stop` and `prevent` work as usual.

## Styles

Each host has one constructed style sheet keeping rules per (layer, address) and updating them in place. A rule for an address also matches every row instance of it, so list rows share one set of rules. Blueprints can style only through the `styleHooks` a part declares, and values are checked against the hook type.

## Layouts

For a layout part (one with `behavior.layout`; see `@migaia/part-layouts`) the renderer creates the elements and calls `layout.attach({ blueprintId, node, element, regions, separators, toggles, skip })` at commit time, then the returned undo function before unmounting. Region element ids come from `layoutRegionId(address, region)`, so the skip link's `href` can be written while rendering.

- **Grid**: sizes go to a dedicated `layout` cascade layer of the style sheet (order `tokens, parts, blueprint, local, layout, stacking`), never a `style` attribute. Each resizable region has a 6-pixel separator track between it and `main`; `main` without a size fills the remaining space; each region scrolls on its own.
- **Separators**: drag with a pointer, or focus and use the arrow keys (10 pixels per press, 50 with Shift; Home and End go to the minimum and maximum). Moving toward `main` always widens the region; right-to-left pages follow the visual direction. By default the new width is saved in `localStorage` (key `part-layout:<blueprint id>:<layout address>:<region>`) and preferred next time; without usable storage it lasts for the current page only, with no error. The options `layout.persistSizes`, `layout.storage` and `layout.storagePrefix` turn saving off, switch to another storage or change the key prefix.
- **Collapse**: when the layout container is narrower than a region's `collapseBelow`, the region becomes a drawer and a toggle button named by the region label appears at the layout's top end corner. The drawer uses the browser Popover API: the toggle, Escape or an outside click closes it; opening moves focus into the drawer and closing returns it to the toggle. When the container widens again the drawer closes and the region returns to its place.
- **F6**: F6 and Shift+F6 move focus between every region on the page that is not collapsed (from outside any region they enter the first or last one). One listener per document is shared by all hosts. Some browsers use F6 to focus the address bar; on a page with a layout that shortcut no longer works inside the page.
- **Skip to main content**: the skip link is clipped to one pixel and appears at the layout's top start corner when it receives keyboard focus.

A renderer may also write the `layout` layer directly with `stylesheet.setLayout(address, rules)`: a rule's `target` is `root`, `region:<name>`, `separator:<name>`, `toggle:<name>` or `skip`, optionally with `state: 'focus-visible'`; this package generates the selectors.

## Aria

`aria.apply` writes `data-part-address`, a stable `id`, relation attributes (addresses resolved to target ids) and `tabindex`. `aria.applyStates` writes state-derived values as `aria-<name>`: booleans become `"true"` / `"false"`, and `undefined` and `null` remove the attribute.

## Observation events

The dom plugin has four built-in event sources. Blueprints subscribe to them in `facets.events` like to `click`, and `options` override the defaults from the plugin options:

| Event | Fires when | `detail` | `options` |
|---|---|---|---|
| `visible` | the element's intersection ratio with the viewport (or a scroll container) reaches `threshold` | `{ ratio }` | `threshold`, `rootMargin`, `root` |
| `hidden` | the ratio drops from reached to not reached | `{ ratio }` | `threshold`, `rootMargin`, `root` |
| `resize` | the element's content box size changes | `{ width, height }` | none |
| `reach-end` | the end of the element enters the scroll container's `rootMargin` | `{}` | `rootMargin`, `root` |

```json5
{
  tag: 'order-list@1',
  id: 'list',
  facets: {
    events: {
      visible: { handler: 'track.impression@1', once: true, options: { threshold: 0.5 } },
      'reach-end': { handler: 'orders.load-more@1', options: { rootMargin: '200px', root: '[data-scroll-area]' } },
    },
  },
}
```

- `root` is a selector: it is looked up among the element's ancestors first, then in the whole document; when nothing matches, the viewport is used.
- Subscriptions with the same `(root, rootMargin, threshold)` share one `IntersectionObserver`, and all `resize` subscriptions share one `ResizeObserver`. Subscribing and unsubscribing take constant time, and the last unsubscribe disconnects the observer. A thousand elements subscribing to `visible` still use one observer.
- Callbacks are delivered per rendered frame, which is browser behaviour: in a background tab or a hidden page they are delayed until the page is visible, not lost.
- The `events.source-options` rule checks `options` against the JSON Schema in the event source descriptor.

## Subscribing to and registering event sources from plugin code

Chart, graphics, motion and other plugin code that follows an element's size or visibility subscribes to a registered event source with `events.observe` instead of creating its own observer. It shares the registry and the observer pool with blueprint subscriptions:

```ts
import { domPlugin, type IDomFeatures } from '@migaia/part-plugin-dom'

// the plugin declares the dependency: features: { events: defineFeature(..., { events: domPlugin.getFeature('events') }) }
const stop = (features.events as IDomFeatures['events']).observe(element, 'resize', {}, (detail) => {
  const { width, height } = detail as { width: number; height: number }
  chart.resize(width, height)
})
// call stop() when the element is removed
```

When no implementation is registered under the name, `observe` throws `EVENT_SOURCE_UNDECLARED`.

To add a new event source, a plugin does two things: it contributes an `event-source` descriptor with `extensions` (its `event` field is the event name; `options` and `detail` are JSON Schemas), and it provides the implementation in `onInstall` with `events.registerSource({ owner, name, subscribe })`. `subscribe(element, options, emit)` starts observing and returns the stop function; each `emit(detail)` call dispatches one event. Registration rules:

- `owner` must be the credential the host handed this plugin generation in `onInstall`; a hand-written `{ name }` is rejected with part-host's `OWNER_INVALID`.
- The catalog must already hold a descriptor from the same plugin whose `event` equals `name`, or the call throws `EVENT_SOURCE_UNDECLARED`. Only with the descriptor in the catalog do blueprints, the editor and doctor know the event exists.
- When another plugin registered the same name, it throws `EVENT_SOURCE_DUPLICATE`; a new generation of the same plugin replaces its earlier entry.
- `registerSource` returns a revoke function; call it when the generation ends (the `signal`'s `abort`).
- When `subscribe` throws, `EVENT_SOURCE_FAILED` is reported and only that subscription fails.

The full example is under [Integrating native browser capabilities](#integrating-native-browser-capabilities).

## Motion

A node's `motion` facet holds one animation per trigger; the renderer plugin attaches it at commit:

| Trigger | Plays when |
|---|---|
| `enter` | the node mounts for the first time |
| `exit` | before the node is removed; the renderer waits for it (at most `motion.exitTimeoutMs`) before removing the node |
| `hover` | the pointer enters; it reverses when the pointer leaves |
| `press` | the pointer goes down; it reverses on release or cancel |
| `visible` | the node enters the viewport (through the `visible` event source) |
| `state` | a bound value changes; the animation is picked from `values` by the value's string form |

Each animation has either `preset` (a preset id) or `keyframes` (Web Animations keyframes keyed by camelCase CSS properties), plus optional `duration` and `delay` (milliseconds, 0–10000), `easing`, `iterations` (a positive number or `'infinite'`) and `stagger` (template rows delayed by their row index):

```json5
{
  tag: 'card@1',
  id: 'card',
  facets: {
    motion: {
      enter: { preset: 'fade-up@1', stagger: 40 },
      exit: { preset: 'fade@1', duration: 150 },
      hover: { keyframes: [{ transform: 'translateY(0)' }, { transform: 'translateY(-2px)' }], duration: 120 },
      state: {
        bind: { $state: 'page.status' },
        values: { error: { preset: 'pulse@1', iterations: 2 } },
      },
    },
  },
}
```

Built-in presets (exported as `BUILTIN_PRESETS`): `fade@1`, `fade-up@1`, `scale-in@1`, `slide-left@1`, `slide-right@1`, `pulse@1`. A preset is a catalog definition of kind `motion-preset`, and a project can contribute its own with `extensions`:

```ts
definePartPlugin({
  name: 'brand-motion',
  extensions: [
    {
      descriptor: {
        kind: 'motion-preset',
        id: 'brand-pop@1',
        keyframes: [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }],
        duration: 220,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      }
    }
  ]
})
```

- The `motion.schema` rule checks the shape of `motion`: keyframe keys must be CSS properties (not names like `onclick`), times stay in range, and exactly one of `preset` and `keyframes` is given; `motion.preset-exists` checks that a referenced preset is in the catalog.
- When the system asks for reduced motion and `motion.reducedMotion` is `respect`, animations jump to their end state.
- When a node plays next and its preset is no longer in the catalog (its plugin was removed), that play is skipped and `MOTION_PRESET_MISSING` is reported.
- When an engine's `animate` throws or an animation fails, `MOTION_ENGINE_FAILED` is reported and the element keeps its end state.

Renderer plugins and other plugins control motion through the `motion` Feature: `attach(node, element, rowIndex)` attaches a node at commit (returns the undo), `play(address, element, trigger, value?)` plays and returns a handle (`finished`, `cancel()`, `reverse()`), `reverse(address)`, `use(name)` switches engines, `current()`, `engines()`, `registerEngine({ owner, name, load })`.

## GSAP engine

The GSAP engine lives in the subpath `@migaia/part-plugin-dom/motion-gsap`; the main entry never references `gsap`. It depends only on `gsap`'s types and you pass the `gsap` object in, usually from a lazy loader:

```ts
import { domPlugin } from '@migaia/part-plugin-dom'

domPlugin({
  motion: {
    engines: {
      gsap: () =>
        Promise.all([import('@migaia/part-plugin-dom/motion-gsap'), import('gsap')]).then(
          ([{ gsapEngine }, { gsap }]) => gsapEngine(gsap)
        )
    },
    engine: 'gsap'
  }
})
```

- Keyframes become one GSAP timeline: the first keyframe is a `set`, each later one a `to` with an equal share of `duration`.
- The engine loads on first use; animations before it finishes loading are played by the built-in Web Animations engine.
- You can also switch at runtime with `motion.use('gsap')`. Running animations stay on their engine; an unregistered name throws `MOTION_ENGINE_UNKNOWN`; a failing loader is reported and thrown as `MOTION_ENGINE_FAILED`, and the previous engine stays in use.
- Other plugins can register engines with `motion.registerEngine({ owner, name, load })`; when another plugin registered the same name it throws `MOTION_ENGINE_DUPLICATE`.

## Integrating native browser capabilities

Blueprints and remote modules hold metadata only: event names, preset ids, part ids and their props. Native browser code lives only in reviewed local plugins, and blueprints refer to it by id. When you need a browser capability:

1. **Check the catalog first.** Open the Catalog tab of the in-site editor, or read the `partom doctor` output, to see whether an event source, motion preset or part already covers it. If so, refer to it in the blueprint.
2. **Otherwise pick the place by the [enhancement order](#enhancement-order).** If only a parameter differs, change a plugin option; to register an implementation at runtime, use a Feature extension point (`events.registerSource`, `motion.registerEngine`); to add a part (for example a chart library or a canvas part), write a plugin that contributes it.
3. **Write local code and contribute a descriptor.** Event sources and presets contribute descriptors with `extensions`, parts with `parts`. With the descriptor in the catalog, blueprints, the editor, doctor and the remote delivery check can recognise the capability.
4. **Merge it into the project after review.** Do not bypass this by writing native code in a blueprint or a remote module; the restricted tier of remote modules cannot reach `window` or the DOM anyway.

Here is a complete project plugin: it declares the `long-press@1` descriptor and registers the implementation of the `long-press` event source. Holding the pointer on an element for `ms` milliseconds (the subscription's `options.ms`, else the plugin option, 500 by default) dispatches one `long-press`:

```ts
import { defineFeature } from '@migaia/plugin-host/features'
import {
  definePartPluginFactory,
  type IGenerationSignal,
  type IPartPluginBody,
  type IPluginOwner
} from '@migaia/part-host'
import { domPlugin, type IDomFeatures, type IEventSourceEmit } from '@migaia/part-plugin-dom'

/** Options of the long-press plugin. */
export type ILongPressOptions = { readonly ms: number }

/** Descriptor blueprints reference: the `long-press` event with its options. */
const LONG_PRESS = {
  kind: 'event-source',
  id: 'long-press@1',
  event: 'long-press',
  detail: { type: 'object' },
  options: { type: 'object', properties: { ms: { type: 'number' } } }
} as const

/** One long-press subscription: fires after holding the pointer for `ms`. */
class LongPress {
  /** Watched element. */
  readonly #element: Element
  /** Hold time. */
  readonly #ms: number
  /** Emits the event. */
  readonly #emit: IEventSourceEmit
  /** Pending timer. */
  #timer: ReturnType<typeof setTimeout> | undefined

  /** Starts listening for presses. */
  constructor(element: Element, ms: number, emit: IEventSourceEmit) {
    this.#element = element
    this.#ms = ms
    this.#emit = emit
    element.addEventListener('pointerdown', this)
    element.addEventListener('pointerup', this)
    element.addEventListener('pointerleave', this)
  }

  /** Starts the timer on press and cancels it on release. */
  handleEvent(event: Event): void {
    clearTimeout(this.#timer)
    if (event.type === 'pointerdown') this.#timer = setTimeout(() => this.#emit({}), this.#ms)
  }

  /** Stops listening. */
  stop(): void {
    clearTimeout(this.#timer)
    this.#element.removeEventListener('pointerdown', this)
    this.#element.removeEventListener('pointerup', this)
    this.#element.removeEventListener('pointerleave', this)
  }
}

/** Starts one subscription with the subscription's `ms` or the plugin default. */
function subscribeLongPress(
  defaults: ILongPressOptions,
  element: Element,
  options: Readonly<Record<string, unknown>>,
  emit: IEventSourceEmit
): () => void {
  /** Press of the subscription. */
  const press = new LongPress(
    element,
    typeof options.ms === 'number' ? options.ms : defaults.ms,
    emit
  )
  return () => press.stop()
}

/** Registers the source with this generation's credential; the revoke runs when it ends. */
function registerLongPress(
  defaults: ILongPressOptions,
  events: IDomFeatures['events'],
  signal: IGenerationSignal,
  owner: IPluginOwner
): void {
  /** Revoke of the registration. */
  const revoke = events.registerSource({
    owner,
    name: 'long-press',
    subscribe: (element, options, emit) => subscribeLongPress(defaults, element, options, emit)
  })
  signal.addEventListener('abort', revoke, { once: true })
}

/** Plugin content: the descriptor, the dom events Feature and the registration. */
function longPressBody(options: ILongPressOptions): IPartPluginBody {
  return {
    extensions: [{ descriptor: LONG_PRESS }],
    features: {
      events: defineFeature((_core, deps: { readonly events: unknown }) => deps.events as object, {
        events: domPlugin.getFeature('events')
      } as never)
    },
    onInstall: (features, signal, owner) =>
      registerLongPress(options, features.events as IDomFeatures['events'], signal, owner)
  }
}

/** Project plugin adding the `long-press` event source. */
export const longPressPlugin = definePartPluginFactory<'long-press', ILongPressOptions>({
  name: 'long-press',
  defaults: { ms: 500 },
  setup: longPressBody
})
```

With it in the project, blueprints can subscribe:

```json5
{ tag: 'order-row@1', id: 'row', facets: { events: { 'long-press': { handler: 'orders.context-menu@1', options: { ms: 600 } } } } }
```

Points to note in the plugin: the descriptor and the implementation come from the same plugin; registration uses the `owner` received in `onInstall`; the revoke hangs on this generation's `signal`, so replacing or removing the plugin revokes it; the default duration is a plugin option, changeable at host level with `config: { 'long-press': { ms: 400 } }` or in project parameters.

## Request layer

The host is runtime-neutral: it assembles requests from interface tables, runs interceptors and keeps the resource cache, but it never calls `fetch` and never reads window focus or network state. This package provides both.

**Transport.** `httpFetchPlugin()` is a separate plugin that fills the host's transport slot with `FetchTransport`:

```ts
import { domPlugin, httpFetchPlugin } from '@migaia/part-plugin-dom'

const host = await createPartHost({ plugins: [domPlugin(), httpFetchPlugin(), reactPlugin(), project.plugin()] })
```

- `FetchTransport.send(request, signal)` calls `fetch` with the request's method, headers and encoded body (`bodyText`) and passes `signal`, so an aborted read makes `fetch` reject with the abort reason.
- It returns `{ status, statusText, headers, body }`: header keys are lower-cased and the body is the response text (`''` when empty). Decoding JSON, checking `result` and turning a non-2xx status into `HTTP_REQUEST_FAILED` are the host's job.
- A host has one transport. To use another implementation, install `defineHttpTransport({ send })` (`@migaia/part-host`) instead of `httpFetchPlugin()`, for example around axios.
- The host reads the current transport on every request: without one, that request fails with `HTTP_TRANSPORT_MISSING`; a transport installed later works too, whatever the plugin order.

**Environment service.** The page integration of `domPlugin` provides the host service `part.environment` (`PageEnvironment`):

| Field | Value |
|---|---|
| `focused` | `document.hasFocus()` |
| `online` | `navigator.onLine` |
| `visible` | `document.visibilityState === 'visible'` |
| `subscribe(listener)` | called on window `focus`, `blur`, `online`, `offline` and document `visibilitychange`; the browser listeners are attached only while there are listeners |

`refetchOnFocus`, `refetchOnReconnect` and `pollInBackground` in a resource's `query` block read this service: stale resources are read again when the window regains focus or the network returns, and `pollInBackground` decides whether polling continues while the page is hidden. The built-in, TanStack and ahooks engines all take their signals from it. A host without `domPlugin` (for example a test in Node) has no such service: these options do nothing and the built-in engine reports the diagnostic `ENVIRONMENT_MISSING` (`part.host`) once, without throwing.

For interface tables, interceptors and read options see the [request layer section of the part-host guide](../part-host/USEGUIDE.en.md).

## Page integration

The dom plugin provides page capabilities to the runtime-neutral host (through host services; the host touches no DOM):

- Dialog container `part.dialog-outlet`: one plain `<div>` at the end of `document.body` per confirm dialog; modality and focus belong to the components inside the confirm fragment.
- Local storage `part.local-storage`, used by `persist: 'local'` state.
- Document `part.document`: the `title` of the blueprint mounted last goes to `document.title` (a route entry's `title` overrides it); route mounts move focus per `focus`.
- Leaving: `beforeunload` asks the browser to confirm while unsaved sources exist; the event source `page-leave` (`part.page-leave` in the design; subscription keys cannot contain `.`) emits `{ dirty, labels }` at the same moment.

## Input event details and cancelable events

For native `input` and `change` of form controls the detail is a frozen `{ value?, checked?, files? }`, so `{ $event: 'value' }` reads the input value; checkboxes and radios carry `checked`; events declaring `files: true` get files with a `blob()` handle. Event sources dispatch with their declared `cancelable`, so `prevent@1` can cancel them; `prevent@1` also applies to component events, and `cancelsComponentEvent(subscription)` lets renderers decide synchronously.

## Global error capture

`domPlugin({ captureNativeErrors: true })` hands the browser's `error` and `unhandledrejection` to the host's single error exit with origin `native`: `onError` receives them and the `part:error` subscriptions of root blueprints are dispatched. The default is `false`, because an error-reporting library the app installs may already listen to both events; with both on, each error arrives twice. An error object an effect chain already reported is not reported again. A thrown value that is not an object (such as `reject('x')`) or a cross-origin script error is wrapped as `NATIVE_ERROR` (the original value on `cause`). Unloading the plugin removes the listeners.

## Window effects

A new window must be opened in the synchronous part of the user's click, or the browser blocks it. Three synchronous platform effects do this; window handles live in the host's handle table (cleared when the host changes generation; the windows themselves stay open):

| Effect | Args | Result |
|---|---|---|
| `part.window.open@1` | `to` or `href`, `target` (default `_blank`), `window` features | `{ window }` handle; `_blank` defaults to `noopener`, and a window that will be navigated later has its `opener` cleared after opening |
| `part.window.navigate@1` | `window`, `to` or `href` | Sends the window to the address with `location.replace` |
| `part.window.close@1` | `window` | Closes it; calling again still resolves |

Typical use: open a blank window inside the click, fetch the address asynchronously, then send the same window there. On failure the `catch` list first closes the opened window (a blocked popup opened none, so `when` skips that step), then shows one toast.

```json
{ "handler": "part.window.open@1", "args": { "target": "_blank", "window": { "noopener": true } },
  "then": [
    { "handler": "cmd.editor.launch@1", "args": { "project": { "$route": "params.project" } } },
    { "handler": "part.window.navigate@1", "args": { "window": { "$origin": "window" }, "href": { "$previous": "url" } } }
  ],
  "catch": [
    { "when": { "$origin": "window" }, "handler": "part.window.close@1", "args": { "window": { "$origin": "window" } } },
    { "handler": "toast.show@1", "args": { "type": "error", "title": { "$error": "message" } } }
  ] }
```

Rule `navigate.window-first` requires the window-opening effect to be the subscription's first step, without `debounce@1`/`throttle@1`; `navigate.window-queue` forbids `concurrency: 'queue'` on such subscriptions (the user activation may have expired by the time a queued run starts).

## Effect scheduling

`domPlugin()` installs the browser scheduler as the host's scheduler by default (option `scheduler`, default `true`; set it to `false` to keep another implementation, or install `browserScheduler()` on its own). A chain step's `schedule` runs like this in a browser:

| Mode | With the API | Without it (fallback) |
| --- | --- | --- |
| `task` | `scheduler.postTask(fn, { priority, delay, signal })`, the chain's signal | `setTimeout(delay)` with a `delay`, else one `MessageChannel` message |
| `yield` | `scheduler.yield()` | `setTimeout(0)` |
| `frame` | `requestAnimationFrame` | — |
| `idle` | `requestIdleCallback(fn, { timeout })` | `setTimeout(0)` |
| `microtask` | `queueMicrotask` | — |

The APIs are detected once when the scheduler is created. A fallback is reported once per host and (mode, fallback) pair as `part.dom` `SCHEDULE_FALLBACK` (`detail` is `{ mode, fallback }`); chain results do not change.

Browser support (MDN browser-compat-data, 2026-11-23): `scheduler.postTask` in Chrome/Edge 94+ and Firefox 142+; `scheduler.yield` in Chrome/Edge 129+ and Firefox 142+; `requestIdleCallback` in Chrome/Edge 47+ and Firefox 55+. Safari (and every browser on iOS) has none of them, so `task`, `yield` and `idle` always use the fallbacks. How the fallbacks differ:

- `MessageChannel` has no priorities: the three priorities run first in, first out; on abort the message still arrives but no longer runs the step.
- A `setTimeout(0)` yield goes to the end of the timer queue, so it yields longer than `scheduler.yield()`; nested timers are clamped to about 4 ms, and background tabs throttle them to a second or more.
- The `idle` fallback does not wait for idle time: it runs as an ordinary task as soon as possible and `timeout` has no effect.

A large `state.patch@1` gives the main thread back about every 5 ms while the page is visible, and not while it is hidden (there is no input to keep responsive, and fallback timers are throttled in the background). A `frame` step keeps waiting while the page is hidden; use it only for layout reads and writes of a visible page.

## Error codes

Source `part.dom`:

- `NATIVE_ERROR`: a captured native error is not an object or comes from a cross-origin script; the original value is on `cause`.
- `WINDOW_BLOCKED`: the browser blocked the popup, or no user activation was left at the call (`reason: 'activation'`).
- `WINDOW_UNKNOWN`: the handle is not in the table.
- `WINDOW_CLOSED`: the window was closed; the handle is dropped.
- `WINDOW_TARGET_INVALID`: `to` is not an in-site path or `href` is not an `http:`/`https:` address.
- `CUSTOM_EVENT_UNNAMESPACED`: a custom event name lacks the plugin prefix.
- `STYLESHEET_UNSUPPORTED`: the environment has no constructable style sheets.
- `MODIFIER_UNAVAILABLE`: a subscription references a modifier no longer in the catalog (its plugin was removed); reported only, no listener installed.
- `MODIFIER_FAILED`: a modifier's `create`, `place`, `handle` or `dispose` threw; original error on `cause`.
- `MODIFIER_PLACEMENT_DELEGATED`: a delegated template-row subscription uses a modifier that moves the listener; delegated listeners always sit on the template host.
- `EVENT_SOURCE_DUPLICATE`: another plugin already registered an event source with that name.
- `EVENT_SOURCE_UNDECLARED`: the registered or observed event source has no descriptor from the same plugin in the catalog, or no registered implementation.
- `EVENT_SOURCE_FAILED`: an event source's `subscribe` threw; only that subscription fails.
- `MOTION_ENGINE_FAILED`: an engine failed to load, its `animate` threw or the animation failed; the element keeps its end state.
- `MOTION_ENGINE_UNKNOWN`: `motion.use` named an engine that is not registered.
- `MOTION_PRESET_MISSING`: an animation references a preset no longer in the catalog; that play is skipped.
- `MOTION_ENGINE_DUPLICATE`: another plugin already registered an engine with that name.

## Build and verify

Tests run in a real Chromium (vitest browser mode).

```bash
pnpm --filter @migaia/part-plugin-dom run fmt
pnpm --filter @migaia/part-plugin-dom run lint
pnpm --filter @migaia/part-plugin-dom run typecheck
pnpm --filter @migaia/part-plugin-dom run test
```


## Automatic `<html lang>` Synchronization

With `domPlugin()` installed, switching locales via `part.locale.set@1` automatically updates `<html lang>` without extra wiring.
