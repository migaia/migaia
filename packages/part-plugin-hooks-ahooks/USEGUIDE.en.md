# `@migaia/part-plugin-hooks-ahooks` guide

## Install

```ts
import { ahooksHooks } from '@migaia/part-plugin-hooks-ahooks'

const host = await createPartHost({
  plugins: [reactPlugin(), ahooksHooks({ responsive: { sm: 0, md: 768, lg: 1200 } })]
})
```

- `ahooksHooks(options)` returns the plugin, named `part-plugin-hooks-ahooks`. It registers 72 hook definitions and provides the per-host channel table of `ahooks.eventEmitter@1`.
- `responsive`: breakpoints of `ahooks.responsive@1` (name → minimum window width), handed to ahooks `configResponsive` when the plugin installs. ahooks keeps breakpoints in a page-level module, so several hosts on one page share the breakpoints installed last.
- Hooks are called only by the React renderer (`@migaia/part-plugin-react`). Without it, nodes still render and `$hook` reads `undefined`.
- `ahooksHookDefinitions` is the array of all definitions, and `ahooksHookId('size')` gives `ahooks.size@1`, for code generation and custom assembly.

## Writing rules

- **Ids.** The ahooks export name without `use`, with a lower-case first letter, prefixed with `ahooks.` and suffixed with `@1`: `useSize` → `ahooks.size@1`.
- **Args.** The `args` of a node `hooks` item is one object; field names are in the table below. Fields accept value references (`$state`, `$prop`, `$item`, `$route`, `$resource`, `$derive`, and `$hook` of an earlier hook). A field that reads `undefined` counts as absent, and ahooks applies its own default.
- **Element targets.** Args named `target`, `containerTarget` and `wrapperTarget` are element targets: omitted, they are the element of the node declaring the hook; given a node address in the same blueprint (for example `"p/list"`), they are that node's element; given `"$document"` or `"$window"`, they are the whole document or window (for example global shortcuts with `ahooks.keyPress@1`, `ahooks.eventListener@1`, `ahooks.mouse@1`). The `target` of `ahooks.clickAway@1` and `ahooks.inViewport@1` may also be an array, meaning several targets; other hooks take one target, and an array fails the args check (`HOOK_ARGS_INVALID`).
- **Results.** `$hook: '<as>'` reads the result object, and `path` reads one field. Functions in the result never reach `$hook`; they are only called as actions. A hook with actions and no data reads as an empty object `{}`; a hook without a result reads `undefined`.
- **Events.** Every ahooks callback becomes a hook event, subscribed as `hook:<as>.<event>`; `$event` reads the detail. DOM event objects are not JSON, so the detail carries only `type` (plus `key` and `code` for keyboard events).
- **Actions.** Every function ahooks returns becomes an action, called with `part.hook.call@1`: `{ "as": "open", "action": "set", "args": { "value": true } }`. Action args are always one object; setters take a `value` field. An action's return value (such as `get` of `ahooks.getState@1` or `getKey` of `ahooks.dynamicList@1`) is the effect result, readable with `$previous`.
- **Derive-id args.** The three args that take functions in ahooks take a derive id instead: `transformer` of `ahooks.eventTarget@1` (the derive receives `{ value }` and returns the transformed value), `shouldUpdate` of `ahooks.scroll@1` (receives `{ left, top }`, returns whether to take the position), and `shouldUpdate` of `ahooks.previous@1` (receives `{ previous, next }`, returns whether to move on). The derive must be synchronous.
- **Channels.** `ahooks.eventEmitter@1` shares one ahooks `EventEmitter` per `channel`: every hook naming the same channel in one host receives the values `emit` sends, the sender included.
- **Rows mainly for code generation.** `ahooks.lockFn@1`, `ahooks.memoizedFn@1`, `ahooks.latest@1`, `ahooks.creation@1`, `ahooks.getState@1`, `ahooks.update@1`, `ahooks.isomorphicLayoutEffect@1` and `ahooks.unmountedRef@1` work in metadata, but their main value is mapping back to `useX(...)` when code is exported. `ahooks.lockFn@1` is a sync hook: its result is the action object and its `run` action returns a promise (`async` describes the result, not actions); to stop repeated triggers in metadata, use the subscription's `concurrency: 'exhaust'`.

## Failures

- Args that fail the schema in the table: the node fails to render and the host reports `HOOK_ARGS_INVALID` (domain `part.host`).
- ahooks throws while rendering: the host reports `HOOK_FAILED` with the original error on `cause`.
- A derive-id arg naming no derive: `HOOK_FAILED` whose `cause` is this package's `DERIVE_UNKNOWN` (domain `part.hooks.ahooks`); naming an async derive: `cause` is `DERIVE_ASYNC`. Fix the id or use a synchronous derive.
- `sendMessage` of `ahooks.webSocket@1` throws (in ahooks) while the connection is not open; the failure of `part.hook.call@1` goes to the subscription's `catch`.

## Behaviour notes

- `ahooks.whyDidYouUpdate@1`: ahooks only logs the changed props to the console; the adapter compares the same props after each commit and emits `changed` with `{ name, changes }`, where `changes` is the object ahooks logs.
- `ahooks.network@1`: `since` is an epoch-millisecond timestamp, empty until the first `online` / `offline` change.
- `ahooks.size@1`: reads `{ width: 0, height: 0 }` before the first measurement.
- `ahooks.reactive@1`: the result is a plain copy per render; the `set` action writes by path (`{ "path": ["user", "name"], "value": "b" }`, segments as in a `$state` segment array).
- `ahooks.setState@1`: the fields of the state object are the result; a state field named `set` is shadowed by the action.
- `ahooks.controllableValue@1`: when `args` carries `value` (even one that reads `undefined`) the hook is controlled and follows `value` only; otherwise it starts from `defaultValue` and `set` changes it. Every `set` emits `change`. ahooks options such as `valuePropName` rename props, which has no meaning in metadata, so they are not offered.
- Storage rows: `ahooks.localStorageState@1` and `ahooks.sessionStorageState@1` serialize as JSON (custom serializer functions cannot be written in metadata); the `remove` action deletes the entry. `set` with `undefined` on `ahooks.cookieState@1` deletes the cookie.
- `ahooks.virtualList@1`: `containerTarget` is the scrolling container and `wrapperTarget` the inner wrapper node whose height and top margin ahooks sets; the `items` result is a list of `{ index, data }` that metadata renders rows from.

## Coverage table

Every ahooks 3.11.0 hook except `useRequest`, `usePagination`, `useInfiniteScroll` (owned by the request layer), `useAntdTable` and `useFusionTable`. `configResponsive` is the `responsive` plugin option; `createUpdateEffect` is covered by `ahooks.updateEffect@1` and `ahooks.updateLayoutEffect@1` and is not registered on its own.

| hook | type | async | Args | Result | Events | Actions |
|---|---|---|---|---|---|---|
| `ahooks.mount@1` | lifecycle | no | — | — | `mount` | — |
| `ahooks.unmount@1` | lifecycle | no | — | — | `unmount` | — |
| `ahooks.updateEffect@1` | lifecycle | no | `deps` | — | `update` | — |
| `ahooks.updateLayoutEffect@1` | lifecycle | no | `deps` | — | `update` | — |
| `ahooks.asyncEffect@1` | lifecycle | no | `deps` | — | `run` | — |
| `ahooks.deepCompareEffect@1` | lifecycle | no | `deps` | — | `change` | — |
| `ahooks.deepCompareLayoutEffect@1` | lifecycle | no | `deps` | — | `change` | — |
| `ahooks.trackedEffect@1` | lifecycle | no | `deps` | — | `change` | — |
| `ahooks.debounceEffect@1` | lifecycle | no | `deps`, `wait`, `leading`, `trailing`, `maxWait` | — | `run` | — |
| `ahooks.throttleEffect@1` | lifecycle | no | `deps`, `wait`, `leading`, `trailing` | — | `run` | — |
| `ahooks.isomorphicLayoutEffect@1` | lifecycle | no | `deps` | — | `layout` | — |
| `ahooks.unmountedRef@1` | lifecycle | no | — | `unmounted` | — | — |
| `ahooks.whyDidYouUpdate@1` | custom | no | `name`, `props` | — | `changed` | — |
| `ahooks.eventListener@1` | events | no | `event`, `target`, `capture`, `once`, `passive`, `enable` | — | `event` | — |
| `ahooks.clickAway@1` | events | no | `target`, `event` | — | `away` | — |
| `ahooks.keyPress@1` | events | no | `keys`, `events`, `exactMatch`, `useCapture`, `target` | — | `press` | — |
| `ahooks.longPress@1` | events | no | `target`, `delay`, `moveThreshold` | — | `press`, `click`, `release` | — |
| `ahooks.drag@1` | events | no | `data`, `target` | — | `start`, `end` | — |
| `ahooks.drop@1` | events | no | `target` | — | `text`, `files`, `uri`, `dom`, `drop`, `paste`, `dragEnter`, `dragLeave`, `dragOver` | — |
| `ahooks.eventTarget@1` | status | no | `initial`, `transformer` | `value` | `change` | `reset`, `change` |
| `ahooks.eventEmitter@1` | events | no | `channel` | — | `event` | `emit` |
| `ahooks.textSelection@1` | environment | no | `target` | `text`, `left`, `right`, `top`, `bottom`, `height`, `width` | — | — |
| `ahooks.interval@1` | events | no | `delay`, `immediate` | — | `tick` | `clear` |
| `ahooks.timeout@1` | events | no | `delay` | — | `timeout` | `clear` |
| `ahooks.rafInterval@1` | events | no | `delay`, `immediate` | — | `tick` | `clear` |
| `ahooks.rafTimeout@1` | events | no | `delay` | — | `timeout` | `clear` |
| `ahooks.countDown@1` | events | no | `leftTime`, `targetDate`, `interval` | `left`, `days`, `hours`, `minutes`, `seconds`, `milliseconds` | `end` | — |
| `ahooks.hover@1` | environment | no | `target` | `hovering` | `enter`, `leave`, `change` | — |
| `ahooks.focusWithin@1` | environment | no | `target` | `focused` | `focus`, `blur`, `change` | — |
| `ahooks.documentVisibility@1` | environment | no | — | `visibility` | — | — |
| `ahooks.network@1` | environment | no | — | `online`, `since`, `rtt`, `type`, `downlink`, `downlinkMax`, `saveData`, `effectiveType` | — | — |
| `ahooks.mouse@1` | environment | no | `target` | `screenX`, `screenY`, `clientX`, `clientY`, `pageX`, `pageY`, `elementX`, `elementY`, `elementH`, `elementW`, `elementPosX`, `elementPosY` | — | — |
| `ahooks.scroll@1` | environment | no | `target`, `shouldUpdate` | `left`, `top` | — | — |
| `ahooks.size@1` | environment | no | `target` | `width`, `height` | — | — |
| `ahooks.inViewport@1` | environment | no | `target`, `rootMargin`, `threshold` | `inViewport`, `ratio` | `change` | — |
| `ahooks.responsive@1` | environment | no | — | breakpoint name → boolean | — | — |
| `ahooks.theme@1` | environment | no | `localStorageKey` | `theme`, `themeMode` | — | `setThemeMode` |
| `ahooks.mutationObserver@1` | events | no | `target`, `attributes`, `attributeFilter`, `attributeOldValue`, `characterData`, `characterDataOldValue`, `childList`, `subtree` | — | `mutate` | — |
| `ahooks.fullscreen@1` | effect | no | `target`, `pageFullscreen` | `isFullscreen`, `isEnabled` | `enter`, `exit` | `enter`, `exit`, `toggle` |
| `ahooks.title@1` | effect | no | `title`, `restoreOnUnmount` | — | — | — |
| `ahooks.favicon@1` | effect | no | `href` | — | — | — |
| `ahooks.external@1` | resource | no | `path`, `type`, `keepWhenUnused` | `status` | — | — |
| `ahooks.webSocket@1` | resource | no | `url`, `reconnectLimit`, `reconnectInterval`, `manual`, `protocols` | `readyState`, `latestMessage` | `open`, `message`, `error`, `close` | `sendMessage`, `connect`, `disconnect` |
| `ahooks.lockFn@1` | compute | no | — | — | — | `run` |
| `ahooks.boolean@1` | status | no | `initial` | `value` | — | `toggle`, `set`, `setTrue`, `setFalse` |
| `ahooks.toggle@1` | status | no | `default`, `reverse` | `value` | — | `toggle`, `set`, `setLeft`, `setRight` |
| `ahooks.counter@1` | status | no | `initial`, `min`, `max` | `value` | — | `inc`, `dec`, `set`, `reset` |
| `ahooks.setState@1` | status | no | `initial` | fields of the state object | — | `set` |
| `ahooks.resetState@1` | status | no | `initial` | `value` | — | `set`, `reset` |
| `ahooks.getState@1` | status | no | `initial` | `value` | — | `set`, `get` |
| `ahooks.safeState@1` | status | no | `initial` | `value` | — | `set` |
| `ahooks.rafState@1` | status | no | `initial` | `value` | — | `set` |
| `ahooks.reactive@1` | status | no | `initial` | fields of the state object | — | `set` |
| `ahooks.map@1` | status | no | `initial` | `entries` | — | `set`, `setAll`, `remove`, `reset` |
| `ahooks.set@1` | status | no | `initial` | `values` | — | `add`, `remove`, `reset` |
| `ahooks.selections@1` | status | no | `items`, `defaultSelected`, `itemKey` | `selected`, `allSelected`, `noneSelected`, `partiallySelected` | — | `select`, `unSelect`, `toggle`, `selectAll`, `unSelectAll`, `toggleAll`, `clearAll`, `setSelected` |
| `ahooks.dynamicList@1` | status | no | `initial` | `list` | — | `insert`, `merge`, `replace`, `remove`, `batchRemove`, `move`, `push`, `pop`, `unshift`, `shift`, `resetList`, `getKey`, `getIndex`, `sortList` |
| `ahooks.historyTravel@1` | status | no | `initial`, `maxLength` | `value`, `backLength`, `forwardLength` | — | `setValue`, `go`, `back`, `forward`, `reset` |
| `ahooks.controllableValue@1` | status | no | `value`, `defaultValue` | `value` | `change` | `set` |
| `ahooks.localStorageState@1` | status | no | `key`, `defaultValue`, `listenStorageChange` | `value` | — | `set`, `remove` |
| `ahooks.sessionStorageState@1` | status | no | `key`, `defaultValue`, `listenStorageChange` | `value` | — | `set`, `remove` |
| `ahooks.cookieState@1` | status | no | `key`, `defaultValue`, `expires`, `path`, `domain`, `secure`, `sameSite` | `value` | — | `set` |
| `ahooks.debounce@1` | compute | no | `value`, `wait`, `leading`, `trailing`, `maxWait` | `value` | — | — |
| `ahooks.throttle@1` | compute | no | `value`, `wait`, `leading`, `trailing` | `value` | — | — |
| `ahooks.debounceFn@1` | events | no | `wait`, `leading`, `trailing`, `maxWait` | — | `call` | `run`, `cancel`, `flush` |
| `ahooks.throttleFn@1` | events | no | `wait`, `leading`, `trailing` | — | `call` | `run`, `cancel`, `flush` |
| `ahooks.previous@1` | compute | no | `value`, `shouldUpdate` | `value` | — | — |
| `ahooks.creation@1` | compute | no | `value`, `deps` | `value` | — | — |
| `ahooks.latest@1` | compute | no | `value` | `value` | — | — |
| `ahooks.memoizedFn@1` | compute | no | — | — | `call` | `call` |
| `ahooks.update@1` | status | no | — | — | — | `update` |
| `ahooks.virtualList@1` | compute | no | `list`, `containerTarget`, `wrapperTarget`, `itemHeight`, `overscan` | `items` | — | `scrollTo` |
