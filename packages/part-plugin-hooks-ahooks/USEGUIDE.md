# `@migaia/part-plugin-hooks-ahooks` 使用指南

## 安装

```ts
import { ahooksHooks } from '@migaia/part-plugin-hooks-ahooks'

const host = await createPartHost({
  plugins: [reactPlugin(), ahooksHooks({ responsive: { sm: 0, md: 768, lg: 1200 } })]
})
```

- `ahooksHooks(options)` 返回插件，插件名 `part-plugin-hooks-ahooks`。它登记 72 个 hook 定义，并为 `ahooks.eventEmitter@1` 提供每个宿主一份的频道表。
- `responsive`：`ahooks.responsive@1` 的断点（名字 → 最小窗口宽度），插件安装时交给 ahooks 的 `configResponsive`。ahooks 把断点存在页面级的模块里，所以同一页面上的多个宿主共用最后一次安装的断点。
- hook 只在 React 渲染器（`@migaia/part-plugin-react`）里调用。没有 React 渲染器时节点照常渲染，`$hook` 读到 `undefined`。
- `ahooksHookDefinitions` 是全部定义的数组，`ahooksHookId('size')` 得到 `ahooks.size@1`，供代码生成与自定义装配使用。

## 写法规则

- **id。** ahooks 导出名去掉 `use`、首字母小写，加前缀 `ahooks.` 与版本 `@1`：`useSize` → `ahooks.size@1`。
- **参数。** 节点 `hooks` 项的 `args` 是一个对象，字段名见下表。字段可以写值引用（`$state`、`$prop`、`$item`、`$route`、`$resource`、`$derive`，以及排在前面的 hook 的 `$hook`）。读到 `undefined` 的字段等于没写，ahooks 用自己的默认值。
- **元素目标。** 表里名为 `target`、`containerTarget`、`wrapperTarget` 的参数是元素目标：不写时就是声明 hook 的节点自己的元素；写同一蓝图里的节点地址（例如 `"p/list"`）时就是那个节点的元素；写 `"$document"`、`"$window"` 时是整个文档或窗口（例如全局快捷键 `ahooks.keyPress@1`、`ahooks.eventListener@1`、`ahooks.mouse@1`）。`ahooks.clickAway@1` 与 `ahooks.inViewport@1` 的 `target` 还可以写成数组，表示多个目标；其他 hook 只接受一个目标，写成数组时参数检查失败（`HOOK_ARGS_INVALID`）。
- **结果。** `$hook: '<as>'` 读结果对象，`path` 读其中一个字段。结果里的函数不进入 `$hook`，只作为动作调用。只有动作、没有数据的 hook，`$hook` 读到空对象 `{}`；没有结果的 hook 读到 `undefined`。
- **事件。** ahooks 的回调参数一律改成 hook 事件，用 `hook:<as>.<事件>` 订阅，详情经 `$event` 读。DOM 事件对象不是 JSON，详情只带 `type`（键盘事件再带 `key`、`code`）。
- **动作。** ahooks 返回的函数一律改成动作，用 `part.hook.call@1` 调用：`{ "as": "open", "action": "set", "args": { "value": true } }`。动作参数总是一个对象，`set` 一类动作取 `value` 字段；动作的返回值（如 `ahooks.getState@1` 的 `get`、`ahooks.dynamicList@1` 的 `getKey`）是效果的结果，可用 `$previous` 读。
- **推导 id 参数。** ahooks 里接收函数的三个参数改成推导 id：`ahooks.eventTarget@1` 的 `transformer`（推导收到 `{ value }`，返回转换后的值）、`ahooks.scroll@1` 的 `shouldUpdate`（收到 `{ left, top }`，返回是否采用这个位置）、`ahooks.previous@1` 的 `shouldUpdate`（收到 `{ previous, next }`，返回是否前进）。推导必须是同步的。
- **频道。** `ahooks.eventEmitter@1` 按 `channel` 共享 ahooks 的 `EventEmitter`：同一宿主里同名频道的所有 hook 都收到 `emit` 发出的值（包括发出者自己）。
- **只用于代码生成的行。** `ahooks.lockFn@1`、`ahooks.memoizedFn@1`、`ahooks.latest@1`、`ahooks.creation@1`、`ahooks.getState@1`、`ahooks.update@1`、`ahooks.isomorphicLayoutEffect@1`、`ahooks.unmountedRef@1` 在元数据里也能用，但主要价值是导出代码时还原 `useX(...)`。`ahooks.lockFn@1` 是同步 hook：结果是动作对象，`run` 动作返回 Promise（`async` 只描述结果，不描述动作）；元数据里要“运行中不重复触发”，用订阅的 `concurrency: 'exhaust'`。

## 失败

- 参数不符合下表的 schema：节点渲染失败，宿主报 `HOOK_ARGS_INVALID`（域 `part.host`）。
- ahooks 在渲染中抛出：宿主报 `HOOK_FAILED`，原错误在 `cause`。
- 推导 id 参数指向不存在的推导：`HOOK_FAILED`，`cause` 是本包的 `DERIVE_UNKNOWN`（域 `part.hooks.ahooks`）；指向异步推导：`cause` 是 `DERIVE_ASYNC`。修正 id，或换成同步推导。
- `ahooks.webSocket@1` 的 `sendMessage` 在连接未打开时由 ahooks 抛错，作为 `part.hook.call@1` 的失败进入订阅的 `catch`。

## 行为说明

- `ahooks.whyDidYouUpdate@1`：ahooks 只在控制台打印变化的属性；适配层在每次提交后用同样的比较发出 `changed`，详情 `{ name, changes }`，`changes` 与 ahooks 打印的对象相同。
- `ahooks.network@1`：`since` 是毫秒时间戳，在第一次 `online` / `offline` 变化之前为空。
- `ahooks.size@1`：第一次测量之前读到 `{ width: 0, height: 0 }`。
- `ahooks.reactive@1`：结果是每次渲染的普通副本；`set` 动作按路径写（`{ "path": ["user", "name"], "value": "b" }`，路径段同 `$state` 的段数组）。
- `ahooks.setState@1`：状态对象的字段就是结果；名为 `set` 的状态字段会被动作遮住。
- `ahooks.controllableValue@1`：`args` 里写了 `value`（即使读到 `undefined`）就是受控模式，值只跟随 `value`；否则从 `defaultValue` 开始由 `set` 改。每次 `set` 都发 `change`。ahooks 的 `valuePropName` 一类选项用于改属性名，在元数据里没有意义，不提供。
- 存储类：`ahooks.localStorageState@1`、`ahooks.sessionStorageState@1` 用 JSON 序列化，自定义序列化函数写不进元数据；`remove` 动作删掉存储项。`ahooks.cookieState@1` 的 `set` 传 `undefined` 删除 cookie。
- `ahooks.virtualList@1`：`containerTarget` 是可滚动容器，`wrapperTarget` 是内层包装节点，ahooks 直接改包装节点的高度与上边距；结果 `items` 是 `{ index, data }` 列表，由元数据按它渲染行。

## 覆盖表

ahooks 3.11.0 除 `useRequest`、`usePagination`、`useInfiniteScroll`（归请求层）与 `useAntdTable`、`useFusionTable` 之外的全部 hook。`configResponsive` 是装配选项 `responsive`；`createUpdateEffect` 由 `ahooks.updateEffect@1` 与 `ahooks.updateLayoutEffect@1` 覆盖，不单独登记。

| hook | type | async | 参数 | 结果 | 事件 | 动作 |
|---|---|---|---|---|---|---|
| `ahooks.mount@1` | lifecycle | 否 | — | — | `mount` | — |
| `ahooks.unmount@1` | lifecycle | 否 | — | — | `unmount` | — |
| `ahooks.updateEffect@1` | lifecycle | 否 | `deps` | — | `update` | — |
| `ahooks.updateLayoutEffect@1` | lifecycle | 否 | `deps` | — | `update` | — |
| `ahooks.asyncEffect@1` | lifecycle | 否 | `deps` | — | `run` | — |
| `ahooks.deepCompareEffect@1` | lifecycle | 否 | `deps` | — | `change` | — |
| `ahooks.deepCompareLayoutEffect@1` | lifecycle | 否 | `deps` | — | `change` | — |
| `ahooks.trackedEffect@1` | lifecycle | 否 | `deps` | — | `change` | — |
| `ahooks.debounceEffect@1` | lifecycle | 否 | `deps`, `wait`, `leading`, `trailing`, `maxWait` | — | `run` | — |
| `ahooks.throttleEffect@1` | lifecycle | 否 | `deps`, `wait`, `leading`, `trailing` | — | `run` | — |
| `ahooks.isomorphicLayoutEffect@1` | lifecycle | 否 | `deps` | — | `layout` | — |
| `ahooks.unmountedRef@1` | lifecycle | 否 | — | `unmounted` | — | — |
| `ahooks.whyDidYouUpdate@1` | custom | 否 | `name`, `props` | — | `changed` | — |
| `ahooks.eventListener@1` | events | 否 | `event`, `target`, `capture`, `once`, `passive`, `enable` | — | `event` | — |
| `ahooks.clickAway@1` | events | 否 | `target`, `event` | — | `away` | — |
| `ahooks.keyPress@1` | events | 否 | `keys`, `events`, `exactMatch`, `useCapture`, `target` | — | `press` | — |
| `ahooks.longPress@1` | events | 否 | `target`, `delay`, `moveThreshold` | — | `press`, `click`, `release` | — |
| `ahooks.drag@1` | events | 否 | `data`, `target` | — | `start`, `end` | — |
| `ahooks.drop@1` | events | 否 | `target` | — | `text`, `files`, `uri`, `dom`, `drop`, `paste`, `dragEnter`, `dragLeave`, `dragOver` | — |
| `ahooks.eventTarget@1` | status | 否 | `initial`, `transformer` | `value` | `change` | `reset`, `change` |
| `ahooks.eventEmitter@1` | events | 否 | `channel` | — | `event` | `emit` |
| `ahooks.textSelection@1` | environment | 否 | `target` | `text`, `left`, `right`, `top`, `bottom`, `height`, `width` | — | — |
| `ahooks.interval@1` | events | 否 | `delay`, `immediate` | — | `tick` | `clear` |
| `ahooks.timeout@1` | events | 否 | `delay` | — | `timeout` | `clear` |
| `ahooks.rafInterval@1` | events | 否 | `delay`, `immediate` | — | `tick` | `clear` |
| `ahooks.rafTimeout@1` | events | 否 | `delay` | — | `timeout` | `clear` |
| `ahooks.countDown@1` | events | 否 | `leftTime`, `targetDate`, `interval` | `left`, `days`, `hours`, `minutes`, `seconds`, `milliseconds` | `end` | — |
| `ahooks.hover@1` | environment | 否 | `target` | `hovering` | `enter`, `leave`, `change` | — |
| `ahooks.focusWithin@1` | environment | 否 | `target` | `focused` | `focus`, `blur`, `change` | — |
| `ahooks.documentVisibility@1` | environment | 否 | — | `visibility` | — | — |
| `ahooks.network@1` | environment | 否 | — | `online`, `since`, `rtt`, `type`, `downlink`, `downlinkMax`, `saveData`, `effectiveType` | — | — |
| `ahooks.mouse@1` | environment | 否 | `target` | `screenX`, `screenY`, `clientX`, `clientY`, `pageX`, `pageY`, `elementX`, `elementY`, `elementH`, `elementW`, `elementPosX`, `elementPosY` | — | — |
| `ahooks.scroll@1` | environment | 否 | `target`, `shouldUpdate` | `left`, `top` | — | — |
| `ahooks.size@1` | environment | 否 | `target` | `width`, `height` | — | — |
| `ahooks.inViewport@1` | environment | 否 | `target`, `rootMargin`, `threshold` | `inViewport`, `ratio` | `change` | — |
| `ahooks.responsive@1` | environment | 否 | — | 断点名 → 布尔值 | — | — |
| `ahooks.theme@1` | environment | 否 | `localStorageKey` | `theme`, `themeMode` | — | `setThemeMode` |
| `ahooks.mutationObserver@1` | events | 否 | `target`, `attributes`, `attributeFilter`, `attributeOldValue`, `characterData`, `characterDataOldValue`, `childList`, `subtree` | — | `mutate` | — |
| `ahooks.fullscreen@1` | effect | 否 | `target`, `pageFullscreen` | `isFullscreen`, `isEnabled` | `enter`, `exit` | `enter`, `exit`, `toggle` |
| `ahooks.title@1` | effect | 否 | `title`, `restoreOnUnmount` | — | — | — |
| `ahooks.favicon@1` | effect | 否 | `href` | — | — | — |
| `ahooks.external@1` | resource | 否 | `path`, `type`, `keepWhenUnused` | `status` | — | — |
| `ahooks.webSocket@1` | resource | 否 | `url`, `reconnectLimit`, `reconnectInterval`, `manual`, `protocols` | `readyState`, `latestMessage` | `open`, `message`, `error`, `close` | `sendMessage`, `connect`, `disconnect` |
| `ahooks.lockFn@1` | compute | 否 | — | — | — | `run` |
| `ahooks.boolean@1` | status | 否 | `initial` | `value` | — | `toggle`, `set`, `setTrue`, `setFalse` |
| `ahooks.toggle@1` | status | 否 | `default`, `reverse` | `value` | — | `toggle`, `set`, `setLeft`, `setRight` |
| `ahooks.counter@1` | status | 否 | `initial`, `min`, `max` | `value` | — | `inc`, `dec`, `set`, `reset` |
| `ahooks.setState@1` | status | 否 | `initial` | 状态对象的字段 | — | `set` |
| `ahooks.resetState@1` | status | 否 | `initial` | `value` | — | `set`, `reset` |
| `ahooks.getState@1` | status | 否 | `initial` | `value` | — | `set`, `get` |
| `ahooks.safeState@1` | status | 否 | `initial` | `value` | — | `set` |
| `ahooks.rafState@1` | status | 否 | `initial` | `value` | — | `set` |
| `ahooks.reactive@1` | status | 否 | `initial` | 状态对象的字段 | — | `set` |
| `ahooks.map@1` | status | 否 | `initial` | `entries` | — | `set`, `setAll`, `remove`, `reset` |
| `ahooks.set@1` | status | 否 | `initial` | `values` | — | `add`, `remove`, `reset` |
| `ahooks.selections@1` | status | 否 | `items`, `defaultSelected`, `itemKey` | `selected`, `allSelected`, `noneSelected`, `partiallySelected` | — | `select`, `unSelect`, `toggle`, `selectAll`, `unSelectAll`, `toggleAll`, `clearAll`, `setSelected` |
| `ahooks.dynamicList@1` | status | 否 | `initial` | `list` | — | `insert`, `merge`, `replace`, `remove`, `batchRemove`, `move`, `push`, `pop`, `unshift`, `shift`, `resetList`, `getKey`, `getIndex`, `sortList` |
| `ahooks.historyTravel@1` | status | 否 | `initial`, `maxLength` | `value`, `backLength`, `forwardLength` | — | `setValue`, `go`, `back`, `forward`, `reset` |
| `ahooks.controllableValue@1` | status | 否 | `value`, `defaultValue` | `value` | `change` | `set` |
| `ahooks.localStorageState@1` | status | 否 | `key`, `defaultValue`, `listenStorageChange` | `value` | — | `set`, `remove` |
| `ahooks.sessionStorageState@1` | status | 否 | `key`, `defaultValue`, `listenStorageChange` | `value` | — | `set`, `remove` |
| `ahooks.cookieState@1` | status | 否 | `key`, `defaultValue`, `expires`, `path`, `domain`, `secure`, `sameSite` | `value` | — | `set` |
| `ahooks.debounce@1` | compute | 否 | `value`, `wait`, `leading`, `trailing`, `maxWait` | `value` | — | — |
| `ahooks.throttle@1` | compute | 否 | `value`, `wait`, `leading`, `trailing` | `value` | — | — |
| `ahooks.debounceFn@1` | events | 否 | `wait`, `leading`, `trailing`, `maxWait` | — | `call` | `run`, `cancel`, `flush` |
| `ahooks.throttleFn@1` | events | 否 | `wait`, `leading`, `trailing` | — | `call` | `run`, `cancel`, `flush` |
| `ahooks.previous@1` | compute | 否 | `value`, `shouldUpdate` | `value` | — | — |
| `ahooks.creation@1` | compute | 否 | `value`, `deps` | `value` | — | — |
| `ahooks.latest@1` | compute | 否 | `value` | `value` | — | — |
| `ahooks.memoizedFn@1` | compute | 否 | — | — | `call` | `call` |
| `ahooks.update@1` | status | 否 | — | — | — | `update` |
| `ahooks.virtualList@1` | compute | 否 | `list`, `containerTarget`, `wrapperTarget`, `itemHeight`, `overscan` | `items` | — | `scrollTo` |
